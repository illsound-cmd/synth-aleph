import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import { createInitialState } from '../src/contracts.js';
import {
  BUNDLED_GENOMES,
  parseFasta,
  parseGenBank,
  parseBam,
  parseRawDNA,
  parseGenomicFile,
  computeSequenceStats,
  searchNCBI,
  fetchNCBISequence,
  applyGenomeToState,
  reverseComplement,
} from '../src/genomics.js';

const STOP_CODONS = new Set(['TAA', 'TAG', 'TGA']);

function makeBgzfBlock(rawBytes) {
  const gz = zlib.gzipSync(rawBytes, { level: 6 });
  assert.equal(gz[0], 0x1f);
  assert.equal(gz[1], 0x8b);
  assert.equal(gz[2], 0x08);
  assert.equal(gz[3], 0x00, 'Expected plain gzip header without existing flags');

  // Insert 8 bytes after the 10-byte header: XLEN(2) + 'B'(1) + 'C'(1) + SLEN(2) + BSIZE(2)
  const totalLen = gz.length + 8;
  const block = Buffer.alloc(totalLen);
  gz.copy(block, 0, 0, 10);
  block[3] = 0x04; // FEXTRA
  block.writeUInt16LE(6, 10); // XLEN = 6
  block[12] = 66; // 'B'
  block[13] = 67; // 'C'
  block.writeUInt16LE(2, 14); // SLEN = 2
  block.writeUInt16LE(totalLen - 1, 16); // BSIZE = total block size - 1
  gz.copy(block, 18, 10);
  return block;
}

function encodeBamSeq(seq) {
  const map = {
    '=': 0, A: 1, C: 2, M: 3, G: 4, R: 5, S: 6, V: 7,
    T: 8, W: 9, Y: 10, H: 11, K: 12, D: 13, B: 14, N: 15,
  };
  const out = Buffer.alloc((seq.length + 1) >> 1);
  for (let i = 0; i < seq.length; i++) {
    const nib = map[seq[i].toUpperCase()] ?? 15;
    if ((i & 1) === 0) out[i >> 1] |= (nib << 4);
    else out[i >> 1] |= nib;
  }
  return out;
}

function buildBamHeader(refs, samText = '@HD\tVN:1.6\n') {
  const textBuf = Buffer.from(samText, 'ascii');
  const refParts = refs.map((r) => {
    const nameBuf = Buffer.from(`${r.name}\0`, 'ascii');
    const rec = Buffer.alloc(4 + nameBuf.length + 4);
    rec.writeInt32LE(nameBuf.length, 0);
    nameBuf.copy(rec, 4);
    rec.writeInt32LE(r.length, 4 + nameBuf.length);
    return rec;
  });
  const head = Buffer.alloc(4 + 4 + textBuf.length + 4);
  head.write('BAM\x01', 0, 'binary');
  head.writeInt32LE(textBuf.length, 4);
  textBuf.copy(head, 8);
  head.writeInt32LE(refs.length, 8 + textBuf.length);
  return Buffer.concat([head, ...refParts]);
}

function buildBamRead({ refID, pos, readName = 'r1', seq, flag = 0, mapq = 60 }) {
  const nameBuf = Buffer.from(`${readName}\0`, 'ascii');
  const cigarBuf = Buffer.alloc(4);
  cigarBuf.writeUInt32LE(seq.length << 4, 0); // op = 0 ('M')
  const seqBuf = encodeBamSeq(seq);
  const qualBuf = Buffer.alloc(seq.length, 30);

  const blockSize = 32 + nameBuf.length + cigarBuf.length + seqBuf.length + qualBuf.length;
  const buf = Buffer.alloc(4 + blockSize);
  buf.writeInt32LE(blockSize, 0);
  const o = 4;
  buf.writeInt32LE(refID, o + 0);
  buf.writeInt32LE(pos, o + 4);
  buf.writeUInt8(nameBuf.length, o + 8);
  buf.writeUInt8(mapq, o + 9);
  buf.writeUInt16LE(0, o + 10); // bin
  buf.writeUInt16LE(1, o + 12); // n_cigar_op
  buf.writeUInt16LE(flag, o + 14);
  buf.writeUInt32LE(seq.length, o + 16);
  buf.writeInt32LE(-1, o + 20); // next_refID
  buf.writeInt32LE(-1, o + 24); // next_pos
  buf.writeInt32LE(0, o + 28); // tlen

  let p = o + 32;
  nameBuf.copy(buf, p);
  p += nameBuf.length;
  cigarBuf.copy(buf, p);
  p += cigarBuf.length;
  seqBuf.copy(buf, p);
  p += seqBuf.length;
  qualBuf.copy(buf, p);
  return buf;
}

function makeMockFile(name, content) {
  const isBinary = content instanceof ArrayBuffer || ArrayBuffer.isView(content);
  return {
    name,
    async text() {
      return isBinary ? new TextDecoder().decode(content) : String(content);
    },
    async arrayBuffer() {
      if (content instanceof ArrayBuffer) return content;
      if (ArrayBuffer.isView(content)) {
        return content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength);
      }
      const enc = new TextEncoder().encode(String(content));
      return enc.buffer.slice(enc.byteOffset, enc.byteOffset + enc.byteLength);
    },
  };
}

test('BUNDLED_GENOMES contains all 5 organisms with exact rosters and valid polyrhythmic ORFs', () => {
  const expected = {
    homo_sapiens: ['CFTR', 'HBB', 'INS', 'FOXP2', 'OPN1LW', 'BDNF', 'TP53', 'CLOCK'],
    arabidopsis: ['RBCL', 'CCA1', 'LHY', 'TOC1', 'FT', 'CHS'],
    drosophila: ['PER', 'TIM', 'CLOCK_DM', 'WHITE', 'SONIC', 'ANTP'],
    octopus: ['ADAR2', 'PCDH1', 'Opsin_OB', 'Syt1', 'AchR', 'Ref1'],
    ecoli: ['lacZ', 'dnaA', 'rpoB', 'recA', 'ftsZ', 'gfpA'],
  };

  assert.deepEqual(Object.keys(BUNDLED_GENOMES).sort(), Object.keys(expected).sort());

  for (const [id, geneNames] of Object.entries(expected)) {
    const genome = BUNDLED_GENOMES[id];
    assert.equal(genome.id, id);
    assert.ok(genome.name && genome.scientificName && genome.taxon && genome.description);
    assert.deepEqual(genome.genes.map((g) => g.gene), geneNames);

    const lengths = new Set();
    for (const g of genome.genes) {
      assert.ok(g.product && g.accession, `${id}.${g.gene} missing metadata`);
      assert.equal(g.frame, 1);
      const seq = g.sequence;
      assert.match(seq, /^[ACGT]+$/, `${id}.${g.gene} must be uppercase ACGT only`);
      assert.ok(seq.length >= 180 && seq.length <= 480, `${id}.${g.gene} length ${seq.length} out of bounds`);
      assert.equal(seq.length % 3, 0, `${id}.${g.gene} length not divisible by 3`);
      assert.equal(seq.slice(0, 3), 'ATG', `${id}.${g.gene} must start with ATG`);
      assert.ok(STOP_CODONS.has(seq.slice(-3)), `${id}.${g.gene} must end with stop codon`);
      for (let i = 3; i < seq.length - 3; i += 3) {
        const codon = seq.slice(i, i + 3);
        assert.ok(!STOP_CODONS.has(codon), `${id}.${g.gene} has internal stop ${codon} at ${i}`);
      }
      lengths.add(seq.length);
    }

    assert.equal(lengths.size, genome.genes.length, `${id} genes should have varied lengths`);
  }
});

test('parseFasta handles RefSeq headers, bracket annotations, IUPAC/RNA sanitization, and CRLF', () => {
  const fasta = [
    '; comment line ignored',
    '>ref|NM_000518.5| Homo sapiens hemoglobin subunit beta (HBB), mRNA',
    'atg gug cau',
    '123 ctg act cct taa',
    '>seq_two [gene=MY_GENE] [protein=Test synth protein] [locus_tag=b0001]',
    'ATGRYSWKMBDHVNTGA',
    '>empty_header_no_bases',
    '123456 !!!',
  ].join('\r\n');

  const genes = parseFasta(fasta);
  assert.equal(genes.length, 2);

  assert.equal(genes[0].accession, 'NM_000518.5');
  assert.equal(genes[0].gene, 'HBB');
  assert.match(genes[0].product, /hemoglobin subunit beta/i);
  assert.equal(genes[0].frame, 1);
  assert.equal(genes[0].sequence, 'ATGGTGCATCTGACTCCTTAA');

  assert.equal(genes[1].gene, 'MY_GENE');
  assert.equal(genes[1].product, 'Test synth protein');
  assert.match(genes[1].sequence, /^[ACGT]+$/);
  assert.equal(genes[1].sequence.length, 17);
  assert.deepEqual(parseFasta(''), []);
});

test('parseGenBank parses CDS features including join(), complement(), nested complement(join()), and codon_start', () => {
  // Construct 60 bp origin sequence (1-based)
  const origin =
    'ATGAAACCCGGG' + // 1..12
    'TTTTTTTT' +     // 13..20 (intron)
    'TTTAGGGCCCTA' + // 21..32
    'AAAA' +         // 33..36 (spacer)
    'CGATCGATCGAT' + // 37..48
    'ATGCCCGGGTAA';  // 49..60
  assert.equal(origin.length, 60);

  const gb = `LOCUS       SYNTEST                   60 bp    DNA     linear   SYN 25-DEC-2026
DEFINITION  Synthetic test record for CDS parser.
ACCESSION   SYN0001
VERSION     SYN0001.2
FEATURES             Location/Qualifiers
     source          1..60
                     /organism="Syntheticus testus"
     CDS             join(1..12,
                     21..32)
                     /gene="JOIN_GENE"
                     /product="Two-exon synthetic
                     joined protein"
                     /protein_id="YP_001.1"
     CDS             complement(join(37..48,49..60))
                     /gene="COMP_JOIN"
                     /product="Reverse strand spliced gene"
                     /codon_start=2
     CDS             join(complement(49..60),complement(37..48))
                     /gene="JOIN_COMP"
                     /product="Equivalent joined complements"
     CDS             <1..12
                     /gene="PARTIAL"
ORIGIN
        1 ${origin.slice(0, 30).toLowerCase()}
       31 ${origin.slice(30).toLowerCase()}
//
LOCUS       NOCDS                     12 bp    DNA     linear   SYN 25-DEC-2026
DEFINITION  Fallback record without CDS.
ACCESSION   SYN0002
ORIGIN
        1 atgtttgggtag
//`;

  const genes = parseGenBank(gb);
  assert.equal(genes.length, 5);

  const joined = genes[0];
  assert.equal(joined.gene, 'JOIN_GENE');
  assert.equal(joined.accession, 'YP_001.1');
  assert.equal(joined.product, 'Two-exon synthetic joined protein');
  assert.equal(joined.frame, 1);
  assert.equal(joined.sequence, origin.slice(0, 12) + origin.slice(20, 32));

  const compJoin = genes[1];
  assert.equal(compJoin.gene, 'COMP_JOIN');
  assert.equal(compJoin.frame, 2);
  const expectedComp = reverseComplement(origin.slice(36, 48) + origin.slice(48, 60));
  assert.equal(compJoin.sequence, expectedComp);

  const joinComp = genes[2];
  assert.equal(joinComp.gene, 'JOIN_COMP');
  assert.equal(joinComp.sequence, expectedComp);

  const partial = genes[3];
  assert.equal(partial.gene, 'PARTIAL');
  assert.equal(partial.sequence, origin.slice(0, 12));

  const fallback = genes[4];
  assert.equal(fallback.accession, 'SYN0002');
  assert.equal(fallback.sequence, 'ATGTTTGGGTAG');
});

test('parseRawDNA sanitizes dirty nucleotide text and strips accidental FASTA headers', () => {
  const result = parseRawDNA('>ignored_header\n  1 atg uuu cgc 2 gga nnn taa\n', 'my riff');
  assert.equal(result.length, 1);
  assert.equal(result[0].gene, 'my_riff');
  assert.equal(result[0].frame, 1);
  assert.equal(result[0].accession, 'CUSTOM');
  assert.equal(result[0].sequence, 'ATGTTTCGCGGAAAATAA');

  assert.deepEqual(parseRawDNA('1234 --- !!!'), []);
});

test('parseBam slices multi-block BGZF, decodes 4-bit nibbles, builds consensus, and rejects invalid headers', async () => {
  const refSeq = 'ATGGTGCATCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCTAA'; // 45 bp
  const snpRead = refSeq.slice(0, 10) + 'A' + refSeq.slice(11); // minority SNP at pos 10
  const iupacRead = 'ATGM=RNAC'; // 9 bp odd length with IUPAC & '=' nibbles

  const headerBuf = buildBamHeader([
    { name: 'chr1', length: 500 },
    { name: 'chr2', length: 200 },
  ]);
  const readsBlock = Buffer.concat([
    buildBamRead({ refID: 0, pos: 100, readName: 'c1_a', seq: refSeq }),
    buildBamRead({ refID: 0, pos: 100, readName: 'c1_b', seq: refSeq }),
    buildBamRead({ refID: 0, pos: 100, readName: 'c1_c', seq: snpRead }),
    buildBamRead({ refID: 1, pos: 20, readName: 'c2_a', seq: iupacRead }),
  ]);

  const bgzf = Buffer.concat([
    makeBgzfBlock(headerBuf),
    makeBgzfBlock(readsBlock),
    makeBgzfBlock(Buffer.alloc(0)), // standard empty BGZF EOF block
  ]);

  const genes = await parseBam(bgzf.buffer.slice(bgzf.byteOffset, bgzf.byteOffset + bgzf.byteLength));
  assert.equal(genes.length, 2);

  // Sorted by read count descending: chr1 (3 reads) then chr2 (1 read)
  assert.equal(genes[0].gene, 'chr1');
  assert.equal(genes[0].accession, 'chr1');
  assert.match(genes[0].product, /3 reads/);
  assert.equal(genes[0].sequence, refSeq);

  assert.equal(genes[1].gene, 'chr2');
  assert.equal(genes[1].sequence.length, 9);
  assert.match(genes[1].sequence, /^[ACGT]+$/);

  // Plain gzip without BC/BSIZE subfield should fail explicitly
  const plainGz = zlib.gzipSync(headerBuf);
  await assert.rejects(
    () => parseBam(plainGz.buffer.slice(plainGz.byteOffset, plainGz.byteOffset + plainGz.byteLength)),
    /BC\/BSIZE/i
  );

  // Non-gzip garbage should fail explicitly
  await assert.rejects(() => parseBam(new Uint8Array(24).fill(0x55).buffer), /BGZF/i);
});

test('parseGenomicFile auto-detects .fasta, .gbk, .bam, and .txt formats', async () => {
  const faGenes = await parseGenomicFile(makeMockFile('sample.fna', '>G1\nATGAAATAA\n'));
  assert.equal(faGenes.length, 1);
  assert.equal(faGenes[0].sequence, 'ATGAAATAA');

  const gbText = `LOCUS T 9 bp DNA\nACCESSION T1\nORIGIN\n1 atgccctag\n//`;
  const gbGenes = await parseGenomicFile(makeMockFile('sample.gbk', gbText));
  assert.equal(gbGenes.length, 1);
  assert.equal(gbGenes[0].sequence, 'ATGCCCTAG');

  const sniffedFa = await parseGenomicFile(makeMockFile('notes.txt', '>SNIFF\nATGGGGTGA\n'));
  assert.equal(sniffedFa[0].gene, 'SNIFF');

  const rawTxt = await parseGenomicFile(makeMockFile('my_melody.txt', 'atg ccc ggg taa'));
  assert.equal(rawTxt[0].gene, 'my_melody');
  assert.equal(rawTxt[0].sequence, 'ATGCCCGGGTAA');

  const bamBuf = Buffer.concat([
    makeBgzfBlock(buildBamHeader([{ name: 'chrX', length: 100 }])),
    makeBgzfBlock(buildBamRead({ refID: 0, pos: 0, seq: 'ATGGGGCCCTAA' })),
    makeBgzfBlock(Buffer.alloc(0)),
  ]);
  const bamGenes = await parseGenomicFile(makeMockFile('reads.bam', bamBuf));
  assert.equal(bamGenes.length, 1);
  assert.equal(bamGenes[0].gene, 'chrX');
  assert.equal(bamGenes[0].sequence, 'ATGGGGCCCTAA');
});

test('computeSequenceStats computes exact base percentages, GC%, start/stop codons, and 64-codon histogram', () => {
  // 5 codons: ATG, AAA, GGG, ATG, TAA -> 15 bp
  // Counts: A=7, C=0, G=5, T=3 -> GC = 5/15 = 33.3%
  const stats = computeSequenceStats('ATGAAAGGGATGTAA');
  assert.equal(stats.lengthBp, 15);
  assert.equal(stats.codons, 5);
  assert.deepEqual(stats.counts, { A: 7, C: 0, G: 5, T: 3 });
  assert.equal(stats.gcPct, 33.3);
  assert.equal(stats.pcts.A, 46.7);
  assert.equal(stats.startCodons, 2);
  assert.equal(stats.stopCodons, 1);
  assert.equal(stats.orfCodonFreq.length, 64);
  assert.equal(stats.orfCodonFreq.reduce((a, b) => a + b, 0), 5);
  assert.equal(stats.orfCodonFreq[0], 1); // AAA = (0,0,0) = 0
  assert.equal(stats.orfCodonFreq[14], 2); // ATG = (0,3,2) = 0*16 + 3*4 + 2 = 14
  assert.equal(stats.topCodons[0].codon, 'ATG');
  assert.equal(stats.topCodons[0].count, 2);

  const empty = computeSequenceStats('');
  assert.equal(empty.lengthBp, 0);
  assert.equal(empty.codons, 0);
  assert.equal(empty.gcPct, 0);
  assert.equal(empty.orfCodonFreq.length, 64);
  assert.deepEqual(empty.topCodons, []);
});

test('applyGenomeToState populates genomeId, loadedGenes, and up to 8 tracks with correct enabled flags', () => {
  const state = createInitialState();
  applyGenomeToState(state, BUNDLED_GENOMES.arabidopsis);

  assert.equal(state.genomeId, 'arabidopsis');
  assert.equal(state.loadedGenes.length, 6);
  // Mutating loadedGenes must not alias BUNDLED_GENOMES
  state.loadedGenes[0].gene = 'MUTATED';
  assert.equal(BUNDLED_GENOMES.arabidopsis.genes[0].gene, 'RBCL');

  for (let i = 0; i < 6; i++) {
    const t = state.tracks[i];
    const g = BUNDLED_GENOMES.arabidopsis.genes[i];
    assert.equal(t.gene, g.gene);
    assert.equal(t.product, g.product);
    assert.equal(t.sequence, g.sequence);
    assert.equal(t.wildTypeSequence, g.sequence);
    assert.equal(t.loopStart, 0);
    assert.equal(t.loopEnd, g.sequence.length);
    assert.equal(t.playheadBase, 0);
    assert.equal(t.loopCount, 0);
    assert.equal(t.enabled, i < 4);
  }
  for (let i = 6; i < 8; i++) {
    assert.equal(state.tracks[i].sequence, '');
    assert.equal(state.tracks[i].enabled, false);
  }

  // Custom array with only 2 genes -> only first 2 enabled
  applyGenomeToState(state, [
    { gene: 'X1', product: 'P1', sequence: 'atgttttaa' },
    { gene: 'X2', product: 'P2', sequence: 'atggggtga' },
  ]);
  assert.equal(state.genomeId, 'custom');
  assert.equal(state.tracks[0].enabled, true);
  assert.equal(state.tracks[1].enabled, true);
  assert.equal(state.tracks[2].enabled, false);
  assert.equal(state.tracks[0].sequence, 'ATGTTTTAA');

  // By string ID
  applyGenomeToState(state, 'homo_sapiens');
  assert.equal(state.genomeId, 'homo_sapiens');
  assert.equal(state.loadedGenes.length, 8);
  assert.equal(state.tracks[3].enabled, true);
  assert.equal(state.tracks[4].enabled, false);
});

test('searchNCBI and fetchNCBISequence parse responses and fail gracefully offline / on timeout', async () => {
  const originalFetch = globalThis.fetch;
  try {
    // 1. Successful searchNCBI
    globalThis.fetch = async (url) => {
      if (url.includes('esearch.fcgi')) {
        return {
          ok: true,
          async json() {
            return { esearchresult: { idlist: ['101', '102'] } };
          },
        };
      }
      if (url.includes('esummary.fcgi')) {
        return {
          ok: true,
          async json() {
            return {
              result: {
                101: { caption: 'NM_000518', accessionversion: 'NM_000518.5', title: 'HBB', organism: 'Homo sapiens', slen: 626 },
                102: { caption: 'NM_000207', accessionversion: 'NM_000207.3', title: 'INS', organism: 'Homo sapiens', slen: 465 },
              },
            };
          },
        };
      }
      throw new Error(`Unexpected URL ${url}`);
    };

    const hits = await searchNCBI('hemoglobin beta');
    assert.equal(hits.length, 2);
    assert.equal(hits[0].accession, 'NM_000518');
    assert.equal(hits[0].lengthBp, 626);
    assert.deepEqual(await searchNCBI('   '), []);

    // 2. fetchNCBISequence fallback from empty GenBank to FASTA
    globalThis.fetch = async (url) => {
      if (url.includes('rettype=gb')) {
        return { ok: true, async text() { return 'LOCUS EMPTY 0 bp DNA\n//'; } };
      }
      if (url.includes('rettype=fasta')) {
        return { ok: true, async text() { return '>NM_000518.5 HBB\nATGAAACCCGGGTAA\n'; } };
      }
      throw new Error(`Unexpected URL ${url}`);
    };
    const fetched = await fetchNCBISequence('NM_000518.5');
    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].sequence, 'ATGAAACCCGGGTAA');

    // 3. Offline failure message
    globalThis.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    await assert.rejects(() => searchNCBI('insulin'), /offline/i);
    await assert.rejects(() => fetchNCBISequence('NM_000207.3'), /offline/i);

    // 4. Timeout AbortError message
    globalThis.fetch = async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    };
    await assert.rejects(() => searchNCBI('insulin'), /timed out/i);
    await assert.rejects(() => fetchNCBISequence('NM_000207.3'), /timed out/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
