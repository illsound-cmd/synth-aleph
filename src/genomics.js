// Genomics data, bundled organisms, file parsers (FASTA, GenBank, BGZF/BAM, raw DNA),
// sequence statistics, NCBI Entrez client, and state loader for SYNTHא.
// Zero external dependencies; pure ES module.

const STOP_CODONS = new Set(['TAA', 'TAG', 'TGA']);

const IUPAC_TO_BASE = {
  A: 'A',
  C: 'C',
  G: 'G',
  T: 'T',
  U: 'T',
  R: 'A',
  Y: 'C',
  S: 'G',
  W: 'A',
  K: 'G',
  M: 'A',
  B: 'C',
  D: 'A',
  H: 'A',
  V: 'A',
  N: 'A',
};

const COMPLEMENT_MAP = {
  A: 'T',
  T: 'A',
  C: 'G',
  G: 'C',
};

const BASE_TO_INDEX = { A: 0, C: 1, G: 2, T: 3 };
const INDEX_TO_BASE = ['A', 'C', 'G', 'T'];
const ALL_CODONS = Array.from({ length: 64 }, (_, idx) => (
  INDEX_TO_BASE[(idx >> 4) & 3] + INDEX_TO_BASE[(idx >> 2) & 3] + INDEX_TO_BASE[idx & 3]
));

// BAM 4-bit nucleotide encoding alphabet (index 0..15)
const BAM_SEQ_ALPHABET = '=ACMGRSVTWYHKDBN';

const BAM_MAX_ALIGNMENT_BYTES = 256 * 1024;
const BAM_MAX_TRACKS = 8;
const BAM_MAX_CONSENSUS_BP = 480;
const BAM_CONSENSUS_SPAN_LIMIT = 600;

const NCBI_EUTILS_BASE = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const NCBI_SEARCH_TIMEOUT_MS = 9000;
const NCBI_FETCH_TIMEOUT_MS = 12000;

function sanitizeDNA(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const upper = raw.toUpperCase();
  let out = '';
  for (let i = 0; i < upper.length; i++) {
    const mapped = IUPAC_TO_BASE[upper[i]];
    if (mapped) out += mapped;
  }
  return out;
}

function reverseComplement(seq) {
  const clean = sanitizeDNA(seq);
  let out = '';
  for (let i = clean.length - 1; i >= 0; i--) {
    out += COMPLEMENT_MAP[clean[i]] || 'A';
  }
  return out;
}

function sanitizeLabel(raw, fallback = 'CUSTOM_DNA') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^\w.\-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return cleaned || fallback;
}

// Curated representative coding-sequence (CDS) excerpts modeled after biological motifs
// (single uninterrupted ORFs, ATG start, terminal stop, coprime/varied codon counts for polyrhythms).
export const BUNDLED_GENOMES = {
  homo_sapiens: {
    id: 'homo_sapiens',
    name: 'Homo sapiens',
    scientificName: 'Homo sapiens',
    taxon: 'Mammalia · Primates',
    description: 'Curated representative human CDS motifs across channel, globin, neural, and circadian genes.',
    genes: [
      {
        gene: 'CFTR',
        product: 'CF transmembrane conductance regulator (motif)',
        accession: 'NM_000492.4',
        frame: 1,
        sequence:
          'ATGCAGAGGTCGCCTCTGGAAAAGGCCAGCGTTGTCTCCAAACTTTTTTTCAGCTGGACC' +
          'AGACCAATTTTGAGGAAAGGATACAGACAGCGCCTGGAATTGTCAGACATATACCAAATC' +
          'CCTTCTGTTGATTCTGCTGACAATCTATCTGAAAAATTGGAAAGAGAATGGGATAGAGAG' +
          'CTGGCTTCAAAGAAAAATCCTAAACTCATTAATGCCCTTCGGCGATGTTTTTTCTGGAGA' +
          'TTTATGTTCTATGGAATCTTTTTATATTTAGGGGAAGTCACCAAAGCAGTACAGCCTCTC' +
          'TTACTGGGAAGAATCATAGCTTCCTATGACCCGGATAACAAGGAGGAACGCTCTATCGCG' +
          'ATTTATCTAGGCATAGGCTTATGCCTTCTCTTTATTGTGAGGACACTGCTCCTACACCCA' +
          'GCCATTTTTGGCCTTCATCACATTGGTTAA',
      },
      {
        gene: 'HBB',
        product: 'Hemoglobin subunit beta (motif)',
        accession: 'NM_000518.5',
        frame: 1,
        sequence:
          'ATGGTGCATCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCCTGTGGGGCAAGGTGAAC' +
          'GTGGATGAAGTTGGTGGTGAGGCCCTGGGCAGGCTGCTGGTGGTCTACCCTTGGACCCAG' +
          'AGGTTCTTTGAGTCCTTTGGGGATCTGTCCACTCCTGATGCTGTTATGGGCAACCCTAAG' +
          'GTGAAGGCTCATGGCAAGAAAGTGCTCGGTGCCTTTAGTGATGGCCTGGCTCACCTG' +
          'TAA',
      },
      {
        gene: 'INS',
        product: 'Insulin prepropeptide (motif)',
        accession: 'NM_000207.3',
        frame: 1,
        sequence:
          'ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGAC' +
          'CCAGCCGCAGCCTTTGTGAACCAACACCTGTGCGGCTCACACCTGGTGGAAGCTCTCTAC' +
          'CTAGTGTGCGGGGAACGAGGCTTCTTCTACACACCCAAGACCCGCCGGGAGGCAGAGGAC' +
          'CTGCAGGTGGGGCAGGTGGAGCTGGGCGGGGGCCCTGGTGCAGGCAGCCTGCAGCCCTTG' +
          'GCCCTGGAGGGGTCCCTGCAGAAGCGTGGCATTGTGGAACAATGCTGTACCAGCATCTGC' +
          'TCCCTCTACCAGCTGGAGAACTACTGCAACTAG',
      },
      {
        gene: 'FOXP2',
        product: 'Forkhead box P2 transcription factor (poly-Q motif)',
        accession: 'NM_014491.4',
        frame: 1,
        sequence:
          'ATGATGCAGGAATCTGCGACAGAGACAATAAGCAACAGTTCAATGAATCAAAATGGAATG' +
          'AGCACTCTAAGCAGCCAATTAGATGCTGGCAGCAGAGATGGAAGATCAAGTGGTGACACC' +
          'AGCTCTGAAGTAAGCACAGTAGAACTGCTGCATCTGCAACAACAGCAGGCTCTCCAGGCA' +
          'GCAAGACAACTTCTTTTACAGCAGCAAACAAGTGGATTGAAATCTCCTAAGAGCAGTGAT' +
          'AAACAGAGACCACTGCAGGTGCCCGTCTCAGTGGCCATGATGACTCCCCAGGTGATCACC' +
          'CCTCAGCAAATGCAGCAGATCCTTCAGCAACAAGTCCTGTCTCCTCAGCAGCTCCAAGCC' +
          'CTTCTCCAACAGCAGCAGTGA',
      },
      {
        gene: 'OPN1LW',
        product: 'Opsin 1 long wave sensitive (motif)',
        accession: 'NM_020061.6',
        frame: 1,
        sequence:
          'ATGGCCCAGCAGTGGAGCCTCCAAAGGCTCGCAGGCCGCCATCCGCAGGACAGCTATGAG' +
          'GACAGCACCCAGTCCAGCATCTTCACCTACACCAACAGCAACTCCACCAGAGGCCCCTTC' +
          'GAAGGCCCGAATTACCACATCGCTCCCAGATGGGTGTACCACCTCACCAGTGTCTGGATG' +
          'ATCTTTGTGGTCATTGCATCCGTTTTCACAAATGGGCTTGTGCTGGCGGCCACCATGAAG' +
          'TTCAAGAAGCTGCGCCACCCGCTGAACTGGATCCTGGTGAACCTGGCGGTCTAA',
      },
      {
        gene: 'BDNF',
        product: 'Brain derived neurotrophic factor (motif)',
        accession: 'NM_170735.6',
        frame: 1,
        sequence:
          'ATGACCATCCTTTTCCTTACTATGGTTATTTCATACTTTGGTTGCATGAAGGCTGCCCCC' +
          'ATGAAAGAAGCAAACATCCGAGGACAAGGTGGCTTGGCCTACCCAGGTGTGCGGACCCAT' +
          'GGGACTCTGGAGAGCGTGAATGGGCCCAAGGCAGGTTCAAGAGGCTTGACATCATTGGCT' +
          'GACACTTTCGAACACGTGATAGAAGAGCTGTTGGATGAGGACCAGAAAGTTCGGCCCAAT' +
          'GAAGAAAACAATAAGGACGCAGACTTGTACACGTCCAGGGTGATGCTCAGTAGTCAAGTG' +
          'CCTTTGGAGCCTCCTCTTCTCTTTCTGCTGGAGGAATAG',
      },
      {
        gene: 'TP53',
        product: 'Tumor protein p53 (proline-rich motif)',
        accession: 'NM_000546.6',
        frame: 1,
        sequence:
          'ATGGAGGAGCCGCAGTCAGATCCTAGCGTCGAGCCCCCTCTGAGTCAGGAAACATTTTCAG' +
          'ACCTATGGAAACTACTTCCTGAAAACAACGTTCTGTCCCCCTTGCCGTCCCAAGCAATGG' +
          'ATGATTTGATGCTGTCCCCGGACGATATTGAACAATGGTTCACTGAAGACCCAGGTCCAG' +
          'ATGAAGCTCCCAGAATGCCAGAGGCTGCTCCCCCCGTGGCCCCTGCACCAGCAGCTCCTA' +
          'CACCGGCGGCCCCTGCACCAGCCCCCTCCTGGCCCCTGTCATCTTCTGTCCCTTCCCAGA' +
          'AAACCTACCAGGGCAGCTACGGTTTCCGTCTGGGCTTCTTGCATTCTGGGACAGCCAAGT' +
          'CTGTGACTTGCACGTACTCCCCTGCCCTCAACAAGATGTTTTGCCAACTGTGA',
      },
      {
        gene: 'CLOCK',
        product: 'Clock circadian regulator bHLH-PAS (motif)',
        accession: 'NM_004898.4',
        frame: 1,
        sequence:
          'ATGTTGTTTACCGTAGCTGCCCAGCAGGAACTTTGGCCTTCGAGGAGGAGCAAGGGGCAG' +
          'GAAAAGAAAAAACAGTTAGAGAAAGAGCGACAAGAAAAAAGAATCCAGATGGAATTTGAA' +
          'GCAAGGGAGCAGAGAAGAAAGCAACAGGAGGACATTCAGGCACGGAGACAGTATTTAAAG' +
          'AAACAGTTTGAATTTTTTAGCCAGAGCCTAGATGACCAGCAAAACACCGCCATTGCTGAG' +
          'CTGCTGGCCACCTTCTTGGACCAGTAG',
      },
    ],
  },

  arabidopsis: {
    id: 'arabidopsis',
    name: 'Arabidopsis thaliana',
    scientificName: 'Arabidopsis thaliana',
    taxon: 'Magnoliopsida · Brassicaceae',
    description: 'Curated plant chloroplast, circadian oscillator, flowering, and flavonoid CDS motifs.',
    genes: [
      {
        gene: 'RBCL',
        product: 'RuBisCO large subunit (motif)',
        accession: 'NC_000932.1',
        frame: 1,
        sequence:
          'ATGTCACCACAAACAGAGACTAAAGCAAGTGTTGGATTCAAAGCTGGTGTTAAAGAGTAC' +
          'AAATTGACTTATTATACTCCTGAGTACCAAACCAAGGATACTGATATCTTGGCAGCATTC' +
          'CGAGTAACTCCTCAACCTGGAGTTCCACCTGAAGAAGCAGGGGCCGCGGTAGCTGCCGAA' +
          'TCTTCTACTGGTACATGGACAACTGTGTGGACCGATGGACTTACCAGTCTTGATCGTTAC' +
          'AAAGGACGATGCTACCACATCGAGCCCGTTGCTGGAGAAGAAAATCAATATATTGCTTAT' +
          'GTAGCTTACCCTTTAGACCTTTTTGAAGAAGGTTCTGTTACTAACATGTTTACTTCCATT' +
          'GTGGGTAATGTATTTGGGTTCAAAGCCCTACGAGCTCTACGTTAA',
      },
      {
        gene: 'CCA1',
        product: 'Circadian clock associated 1 MYB (motif)',
        accession: 'NM_130244.3',
        frame: 1,
        sequence:
          'ATGGAGACAAATTCGTCTGGAGAAGAAGGTAGAGGCATCTTCAAGAAGAAGAAAAAGAAG' +
          'AAGCAAAAACAGAGAGAAGAAGCTTGGACGGAGGAAGAGCATGAGAAGTTCATCAAGGAG' +
          'GCTCTGATGCGTGGTCCTAAGTGGAAAGACATAGCTTCTTCAGTGGAAGAAAGAACAGAA' +
          'CAAGATCTCAAAGATCATCTGATGGCTTGGCTCAAGTCTGAGAAGAGTGTTACAGAGACT' +
          'ATCAAGAGTAGCATGGCTGATGATGTTCAGCATAGCTAA',
      },
      {
        gene: 'LHY',
        product: 'Late elongated hypocotyl MYB (motif)',
        accession: 'NM_099988.4',
        frame: 1,
        sequence:
          'ATGGATACTAATACATCTGGAGAAGAGGCTAGAGGTGGAGAGGAGGTTCAAAGAGATGGA' +
          'GGAGATAGAAACAAGTTTAAAGAGGCAGAGGCTGGTTGGACTGAAGAAGAGCATGAAAAG' +
          'TTCCTTAATGAGGCAATCAGACTTGGACCTGAGTGGAGAGATATAGCTGCCAAGGTGAAG' +
          'GAAAGAACCGGACAAGATCTTAAGGACCACCTCGTTGCTTTGGTTAAGAGAGACAAGACT' +
          'GCTTCTAACAACAGCTCATCCTCTGATGTAGCTGCACCAGTTGATGTTGATGCTGCTGCT' +
          'CCTTTGTAA',
      },
      {
        gene: 'TOC1',
        product: 'Timing of CAB expression 1 PRR (motif)',
        accession: 'NM_125531.3',
        frame: 1,
        sequence:
          'ATGGATTTGAACGGTGAGTGTAAGTCTTTAGAGGACGAGGAGGAGAAGGAGAAACAAAGA' +
          'ATCGCTGTTACTCATGGTAACACTAAGGTTGTTTTAGAGATCAAAGAGCAAGAGATCATG' +
          'GATGTAGTTGCTGATGGTGCACCTAGACGTTCTCAGATTCCATCTAGGACTTCTCAGAAG' +
          'GCATTTGCAGCCAAGAGATTCAAGGTTGTGGAGAATTAG',
      },
      {
        gene: 'FT',
        product: 'Flowering locus T florigen PEBP (motif)',
        accession: 'NM_105222.3',
        frame: 1,
        sequence:
          'ATGTCTATAAATATAAGAGACCCTCTTATAGTAAGCAGAGTTGTTGGAGACGTTCTTGAT' +
          'CCGTTTAATAGATCAATCACTCTAAAGGTTACTTATGGCCAAAGAGAGGTGACTAATGGA' +
          'TTGGATCTAAGGCCTTCTCAGGTTCAAAACAAGCCAAGAGTTGAGATTGGTGGAGAAGAC' +
          'CTCAGGAACTTCTATACTTTGTAA',
      },
      {
        gene: 'CHS',
        product: 'Chalcone synthase polyketide motif',
        accession: 'NM_121396.4',
        frame: 1,
        sequence:
          'ATGGTGATGGCTGGTGCTTCTTCTTTGGACGAGATCAGACAAGCTCAAAGAGCTGATGGT' +
          'CCAGCTGGTGTTGTTACTATAGGTACTGCTACTCCTCCAAACTGTGTTGACCAATCTACT' +
          'TACCCTGACTACTACTTCAGAATCACAAACTCTGAACACAAAACTGAACTTAAAGAGAAG' +
          'TTCAAGAGACTTTGTGAGAAATCAATGATTAAGAGAAGATATATGCACTTGACTGAGGAG' +
          'ATTCTTAAGGAGAATCCTAATATGTGTGCTTACATGGCTCCATCTCTCGACGTTAGACAA' +
          'GACATTGTTGTAGTTGAGGTTCCTAAGTTGGGAAAGGAGGCTGCTACCAAGGCAATCAAA' +
          'GAGTGGGGTCAGCCTAAGAGCAAGATCACCCATTTGGTCTTCTGTACTACTTCAGGTGTT' +
          'GACATGCCTGGTGCTGACTACCAGCTGTGA',
      },
    ],
  },

  drosophila: {
    id: 'drosophila',
    name: 'Drosophila melanogaster',
    scientificName: 'Drosophila melanogaster',
    taxon: 'Insecta · Diptera',
    description: 'Curated fruit fly circadian, pigment transporter, morphogen, and homeobox CDS motifs.',
    genes: [
      {
        gene: 'PER',
        product: 'Period circadian protein (Thr-Gly repeat motif)',
        accession: 'NM_057497.4',
        frame: 1,
        sequence:
          'ATGGAAGGAGGCGAATCTACAGAGTCCACTCACACAAACACCAACGGCAACTCGCACAGC' +
          'ACCAGCTCCAGCGGTTACGGCGGTAAGCCATCAACGCAGGCCTCCGCCTCCAAGGGTGGC' +
          'ACCGGCACCGGTACAGGTACCGGCACCGGTACTGGTACGGGGACCGGCACCGGTACGGGA' +
          'ACCGGCACCGGTACTGGCACCGGTACCGGTACTGGGACCGGCACGGGTACTGGCACCGGC' +
          'CAGGTTGCTGGAATGATGAAGGCGGGCAGTGAGCAGATGGTGACCAAGTACGAGGACTCC' +
          'AGCCTGTCGGAGGTGCAGGTGGGCAGCAGCTCCTCCGTGTCGGCCCTGATCCACAAGCGC' +
          'GAGACCATCCTGGAGATGAAGGGCCTGAAGACCGCCTCCGTGGAGTCGACCGGCTAA',
      },
      {
        gene: 'TIM',
        product: 'Timeless circadian partner (motif)',
        accession: 'NM_078739.4',
        frame: 1,
        sequence:
          'ATGGACTGGTTGCTAGCTACTCCACAGCTGGAGCAAGCATTCAGCCAACTACTCAAACAG' +
          'CACCTCTCCAACGGTAACCTGGTGGAGATACTGCAGAACGTCAAGGACTACAACATGGAG' +
          'GAGAGCCTGGACACGGCCAAGTACGCCATCGAGGAGCTGGCCAAGCTGATGAACATGGCC' +
          'CAGGACAAGGCCCTGCAGAAGGAGGACCTGGAGGACCTGAAGCGCATCCTGGACTCCGTG' +
          'GCCAAGTTCGTGGAGCAGAACCAGATCGAGGAGCAGGTGAAGGCCGAGATCGCCCGCCTC' +
          'AACCTGGCCAAGATCGAGAACCACAAGTGGATCGAGTAG',
      },
      {
        gene: 'CLOCK_DM',
        product: 'Clock circadian bHLH-PAS regulator (motif)',
        accession: 'NM_057479.4',
        frame: 1,
        sequence:
          'ATGGACGACGAGAGCGACGACAAGGAGCGAGCCCGGGAGAGCCGGATCCAGTCGCGGGAC' +
          'GAGCACCGGAAGAAGCGCGAGAAGGAGAACGACCGCGAGCGGGAGGCCAAGCACCTGGAC' +
          'GCCCTGGTGGCCACCCTGCAGACCCTGGAGAACCGGGAGTTCGACCTGAAGCGGCGCTTC' +
          'AAGATCCTGGCCAGCACCGACGAGAACCAGATCGAGCGGAAGATGAAGGCCATGCAGCTG' +
          'ATCGACGAGATGGTGGCCAAGTACCAGGACGAGCTGCGCCGGCTGCAGTGA',
      },
      {
        gene: 'WHITE',
        product: 'White ABC eye-pigment transporter (motif)',
        accession: 'NM_057439.5',
        frame: 1,
        sequence:
          'ATGGGCCAAGAGGATCAGGAGTTCGTCGCCGAGCGGAAGAAGAGCCTGGAGAAGACCTGC' +
          'AACAGCGGCAGCTCCTCCGTGCCCAGCGTCGCCCTGGTCAACCTGGAGAAGGACCTGAAG' +
          'CTGCTGCACGGCAACACCCTGGCCAAGTTCGGCAAGATCCTGGGCACCTACGGCGCCATC' +
          'TCCGGCAAGAACCTGCTGGTGCTGGCCACCGACAGCGTGGCCTCCGGCCTGGGCCTGAAG' +
          'ATCCTGGCCATGGGCGAGAAGGTGGTGGCCGAGAACGGCCGGATCGTGGGCCACCTGGAG' +
          'GGCTACGTGCAGCAGGACGACCTGTTCATCGGCTCGCTGACGGTGCTGGAGCACCTGCAG' +
          'CTGATGGCCGCCCACCTGAAATAA',
      },
      {
        gene: 'SONIC',
        product: 'Hedgehog morphogen N-terminal motif',
        accession: 'NM_079729.4',
        frame: 1,
        sequence:
          'ATGGATAACCACAGCTCAGTGCCTTGGGCGTCAGCCGCCACCGTCACCTCCCTGGAGGAT' +
          'GGCACCATCCTGCAGCTGAAGAAGGCGTACAACGCCAAGGGCAAGGGCCTGGTGCCCATC' +
          'AACCTGGGCGGCAAGATCTTCGACCTGGAGAAGGAGCTGAACCAGGCCCTGGCCAAGATC' +
          'AAGCAGGTGATGTTCGAGGGCCAGTCCTGA',
      },
      {
        gene: 'ANTP',
        product: 'Antennapedia homeodomain motif',
        accession: 'NM_079532.4',
        frame: 1,
        sequence:
          'ATGACGATGAGTACAAACAACTGTGAGAGCAGCCACGGCACCCAGTCGCAGCCCAAGGGC' +
          'CGGCAGACCTACACCCGCTACCAGACGCTGGAGCTGGAGAAGGAGTTCCACTTCAACCGC' +
          'TACCTGACCCGCCGCCGCCGCATCGAGATCGCCCACGCCCTGTGCCTGACCGAGCGCCAG' +
          'ATCAAGATCTGGTTCCAGAACCGCCGCATGAAGTGGAAAAAGGAGAACTAA',
      },
    ],
  },

  octopus: {
    id: 'octopus',
    name: 'Octopus bimaculoides',
    scientificName: 'Octopus bimaculoides',
    taxon: 'Cephalopoda · Octopoda',
    description: 'Curated cephalopod RNA-editing, protocadherin, opsin, synapse, and reflectin CDS motifs.',
    genes: [
      {
        gene: 'ADAR2',
        product: 'Adenosine deaminase acting on RNA 2 (motif)',
        accession: 'XM_014933102.2',
        frame: 1,
        sequence:
          'ATGGATTCTAATGAAGAAATTAAAAATTTAATGGATAATCTTAAAGCTAAAAATGCTATG' +
          'AGTGATTTGTATTTAATTGGTAAACCAGAAGGTAATCCTATTTTACAAGATTATGGAAAA' +
          'AATGCTAATATTATTTGTAAAGAAAGTGGTAAAGGTATTTTTGTTATTGAAAATGAAGAA' +
          'GGTAATAAATATATTGCAGCAATTTGTAAAGAACAAGATGTTATGAATGGTCCAGTACAT' +
          'GCTGCTATTATGTCTTGTGCTGATAATATTGCTAATATGATGAATGGTATTCCACCATTA' +
          'AATGTTCCAGAAGCAATTTTTGCAATTACTGTTGAAGATGATTATGTTAATGTTAAATGG' +
          'AATGATGAAATTAAAGAATTAGAAGAATATGGTAAAAAAGCTGGTATTGTTAATAAATAT' +
          'ATGTTATAA',
      },
      {
        gene: 'PCDH1',
        product: 'Clustered protocadherin neural adhesion (motif)',
        accession: 'XM_014921408.2',
        frame: 1,
        sequence:
          'ATGAAAATTAATAAATTTGTTATTTTAATTACTTTAATTTTATTTACTACTAATGCTTCA' +
          'CAAGAAATTCAAATTGAAGAACAAGAAAATGGAACTATTGGTGGAAATATTAATGATATA' +
          'AAACAAGTTTTAGATTTAACTGAAAATATGAATGGAACAATTTATTATACTATTGAACAA' +
          'GATAATTTAAATAAATTAAAAATTAATGAAAAAACAGGAACTATTACAACAGTTAAACAA' +
          'TTAGATAGAGAAACAACTCAAGATTATGAATTAACTGTTAAAGCTATTGATAATGGTGTA' +
          'CCACCAACTACTGGAACAGTTATTGTTAAAATTATTGATGTTAATGATAATGCTCCACAA' +
          'TAA',
      },
      {
        gene: 'Opsin_OB',
        product: 'Cephalopod rhabdomeric opsin (motif)',
        accession: 'XM_014938011.2',
        frame: 1,
        sequence:
          'ATGGTTGAACCTAATGGTACTACTGGTATTATTGATGGTTATAATAAAGCTGGTATTGTT' +
          'TTAGATGCTACTCAATATTTTTATGCTTGGGCTCCAACTATTTGGTTTACTATTTTAGTT' +
          'GGTGCTATTGGTAATGGTGTTGTTTTAGTTTGTTTTATTAGAAATGCTAAATTACAAACA' +
          'CCTACTAATTATTTAATTGTTAATTTAGCTTTAGCTGATATTTTAGTTGGAGCTGTTGGA' +
          'ATGCCATTTTCTATTATTGATTATATTGTTGGAACTTGGAATTGGGGTTATATTATTTGT' +
          'AAAATTACTGGTGTTTATTAA',
      },
      {
        gene: 'Syt1',
        product: 'Synaptotagmin-1 C2 calcium sensor (motif)',
        accession: 'XM_014926544.2',
        frame: 1,
        sequence:
          'ATGGAAGATGCTAAAGATGCTAAAGAAGAAGGTAAACTTTCTTTTGAAGATTATGTACCA' +
          'AAAGAACAAGTTCAAGAATTAGTTCAAATTGTTAAAGATTTTGATTTAACTGATGGAGAA' +
          'AATGATATTTTAGCTGTTAAAGAAACTATTGATCCTGATGAATTAATTGGAGAAATTGTT' +
          'TTAGAAATTGATTCTAAAGATCCTAAAGATGTTGGAAAAACTGATTTAGTTTTAGCTAAT' +
          'TTTTGGTAG',
      },
      {
        gene: 'AchR',
        product: 'Acetylcholine receptor channel subunit (motif)',
        accession: 'XM_014929780.2',
        frame: 1,
        sequence:
          'ATGGCATTATTGTTTGTTGTTACAACTATTGTATTTAATGTTACATTAGCTAGTGAAGAT' +
          'AAAAAATTAGTTAAAGATTTATTTAATAATTATAATCCTGTTGTTAGACCTGTTGTTAAT' +
          'GAAACTGATAAATTAGTTACTGTATTTGGATTAGAATTAATTCAAATTAATGAAGTTGAT' +
          'GAACAAAATCAAATTACTACTACTAATATTTGGTTAGAAATGGATTGGTTTGATTATAAA' +
          'TTAATTTGGAATGATCCTGATTATGGTGGTGTTAAAGTTTTAGATATTCCAACTACAATA' +
          'TAA',
      },
      {
        gene: 'Ref1',
        product: 'Reflectin iridescence structural repeat (motif)',
        accession: 'XM_014934812.2',
        frame: 1,
        sequence:
          'ATGAACAGATACATGATGAACAGAGGCAGATACATGGATATGAGCAGATACATGGATATG' +
          'CAGGGAAGATACATGGGTAGAATGAACCGCTACATGGACAGAATGAGCGGCTACATGAGA' +
          'AACGGAAGATACATGATGGACAGAGGACGGTACATGAGAATGAGAGGCTACATGGATAGA' +
          'ATGCGCAGATACATGGATATGTAA',
      },
    ],
  },

  ecoli: {
    id: 'ecoli',
    name: 'Escherichia coli K-12',
    scientificName: 'Escherichia coli',
    taxon: 'Bacteria · Enterobacteriaceae',
    description: 'Curated bacterial operon, replication, transcription, division, and reporter CDS motifs.',
    genes: [
      {
        gene: 'lacZ',
        product: 'Beta-galactosidase (alpha + catalytic motif)',
        accession: 'NC_000913.3',
        frame: 1,
        sequence:
          'ATGACCATGATTACGGATTCACTGGCCGTCGTTTTACAACGTCGTGACTGGGAAAACCCT' +
          'GGCGTTACCCAACTTAATCGCCTTGCAGCACATCCCCCTTTCGCCAGCTGGCGTAATAGC' +
          'GAAGAGGCCCGCACCGATCGCCCTTCCCAACAGTTGCGCAGCCTGAATGGCGAATGGCGC' +
          'TTTGCCTGGTTTCCGGCACCAGAAGCGGTGCCGGAAAGCTGGCTGGAGTGCGATCTTCCT' +
          'GAGGCCGATACTGTCGTCGTCCCCTCAAACTGGCAGATGCACGGTTACGATGCGCCCATC' +
          'TACACCAACGTGACCTATCCCATTACGGTCAATCCGCCGTTTGTTCCCACGGAGAATCCG' +
          'ACGGGTTGTTACTCGCTCACATTTAATGTTGATGAAAGCTGGCTACAGGAAGGCCAGACG' +
          'CGAATTATTTTTGATGGCGTTAACTCGGCGTTTCATCTGTGGTGCAACTAA',
      },
      {
        gene: 'dnaA',
        product: 'Chromosomal replication initiator AAA+ (motif)',
        accession: 'NP_418157.1',
        frame: 1,
        sequence:
          'ATGTCACTTTCGCTTTGGCAGCAGTGTCTTGCCCGATTGCAGGATGAGTTACCAGCCACA' +
          'GAATTCAGTATGTGGATACGCCCATTGCAGGCGGAACTGAGCGATAACACGCTGGCCCTG' +
          'TACGCGCCGAACCGTTTTGTCCTCGATTGGGTACGGGACAAGTACCTTAATAATATCAAT' +
          'GGACTGCTAACCAGTTTCTGCGGAGCGGATGCCCCACAGCTGCGTCTTGAAGTCGGTGGC' +
          'GATGCGCCGCTGCTGCGTGTTGACGGCAACAAGACCGGCGACGGCTTCTCGCTGGAGCGC' +
          'ATCTTCCGCGACAACGTGCTGGTCACCAAGTACGAGAAGGCCCACGAGCTGGCGCTGCGC' +
          'CACCTGGAGAAGAACTTCTGA',
      },
      {
        gene: 'rpoB',
        product: 'RNA polymerase beta subunit (motif)',
        accession: 'NP_418414.1',
        frame: 1,
        sequence:
          'ATGGTTTACTCCTATACCGAGAAAAAACGTATTCGTAAGGATTTTGGTAAACGTCCACAA' +
          'GTTCTGGATGTACCTTATCTCCTTTCTATCCAGCTTGACTCGTTTCAGAAATTTATCGAG' +
          'CAAGATCCTGAAGGGCAGTATGGTCTGGAAGCTGCTTTCCGTTCCGTATTCCCGATTCAG' +
          'AGCTACAGCGGTAATTCCGAGCTGCAATACGTCAGCTACCGCCTTGGCGAACCGGTGTTT' +
          'GACGTCCAGGAATGTCAAATCCGTGGCGTGACCTATTCCGCACCGCTGCGCGTTAAACTG' +
          'CGTCTGGTGATCTATGAGCGCGAAGCGCCGGAAGGCACCGTAAAAGACATTAAAGAACAA' +
          'GAAGTCTACATGGGCGAAATTCCGCTCATGACAGACAACGGTACCTTTGTTATCAATGGT' +
          'TAA',
      },
      {
        gene: 'recA',
        product: 'Recombinase A ATPase filament (motif)',
        accession: 'NP_417179.1',
        frame: 1,
        sequence:
          'ATGGCTATCGACGAAAACAAACAGAAAGCGTTGGCGGCAGCACTGGGCCAGATTGAGAAA' +
          'CAATTTGGTAAAGGCTCCATCATGCGCCTGGGTGAAGACCGTTCCATGGATGTGGAAACC' +
          'ATCTCTACCGGTTCGCTTTCACTGGATATCGCGCTTGGGGCAGGTGGTCTGCCGATGGGC' +
          'CGTATCGTCGAAATCTACGGACCGGAATCTTCCGGTAAAACCACGCTGACGCTGCAGGTG' +
          'ATCGCCGCAGCGCAGCGTGAAGGTAAAACCTGTGCGTTTATCGATGCTGAACACGCGCTG' +
          'GACCCAATCTACGCACGTAAACTGGGCGTAGATATCGACAACCTGCTGTAA',
      },
      {
        gene: 'ftsZ',
        product: 'Cell division GTPase ring protein (motif)',
        accession: 'NP_414637.1',
        frame: 1,
        sequence:
          'ATGTTTGAACCAATGGAACTTACCAATGACGCGGTGATTAAAGTCATCGGCGTCGGCGGC' +
          'GGCGGCGGTAATGCTGTTGAACACATGGTGCGCGAGCGCATTGAAGGTGTTGAATTCTTC' +
          'GCGGTAAATACCGATGCACAAGCGCTGCGTAAAACAGCGGTTGGACAGACGATTCAAATC' +
          'GGTAGCGGTATCACCAAAGGACTGGGCGCTGGCGCTAATCCAGAAGTTGGCCGCAATGCG' +
          'GCTGATGAGGATCGCGATGCATTGCGTGCGGCGCTGGAAGGTTAA',
      },
      {
        gene: 'gfpA',
        product: 'Green fluorescent reporter (SYG chromophore motif)',
        accession: 'AB012345.1',
        frame: 1,
        sequence:
          'ATGAGTAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAATTAGATGGT' +
          'GATGTTAATGGGCACAAATTTTCTGTCAGTGGAGAGGGTGAAGGTGATGCAACATACGGA' +
          'AAACTTACCCTTAAATTTATTTGCACTACTGGAAAACTACCTGTTCCATGGCCAACACTT' +
          'GTCACTACTTTCTCTTACGGTGTTCAATGCTTTTCCCGTTATCCGGATCACATGAAGCGT' +
          'TAG',
      },
    ],
  },
};

function parseFastaHeader(headerLine, index) {
  const raw = headerLine.replace(/^>\s*/, '').trim();
  if (!raw) {
    return {
      gene: `SEQ_${index + 1}`,
      product: 'FASTA sequence',
      accession: `FASTA_${index + 1}`,
    };
  }

  let accession = '';
  let gene = '';
  let product = '';

  // Key=value NCBI annotation brackets e.g. [gene=CFTR] [protein=...] [locus_tag=...]
  const geneTag = raw.match(/\[gene=([^\]]+)\]/i);
  const locusTag = raw.match(/\[locus_tag=([^\]]+)\]/i);
  const proteinTag = raw.match(/\[protein=([^\]]+)\]/i);
  if (geneTag) gene = geneTag[1].trim();
  else if (locusTag) gene = locusTag[1].trim();
  if (proteinTag) product = proteinTag[1].trim();

  // Strip bracketed annotations for clean token/description parsing
  const stripped = raw.replace(/\s*\[[^\]]+=[^\]]+\]/g, '').trim();

  if (stripped.includes('|')) {
    const parts = stripped.split('|').map((s) => s.trim()).filter(Boolean);
    // e.g. ref|NM_000518.5| Homo sapiens hemoglobin...
    const refIdx = parts.findIndex((p) => /^(ref|gb|emb|dbj|tpg|sp|tr)$/i.test(p));
    if (refIdx >= 0 && parts[refIdx + 1]) {
      accession = parts[refIdx + 1].split(/\s+/)[0];
      const tail = parts.slice(refIdx + 2).join(' ').trim();
      if (!product && tail) product = tail;
    } else if (parts.length >= 2) {
      gene = gene || parts[0].split(/\s+/)[0];
      accession = parts[1].split(/\s+/)[0];
      product = product || parts.slice(2).join(' ').trim() || raw;
    } else {
      accession = parts[0].split(/\s+/)[0];
    }
  } else {
    const firstSpace = stripped.search(/\s/);
    if (firstSpace === -1) {
      accession = stripped;
      gene = gene || stripped;
    } else {
      accession = stripped.slice(0, firstSpace);
      const desc = stripped.slice(firstSpace + 1).trim();
      if (!product && desc) product = desc;
    }
  }

  // Extract gene symbol in parentheses at end of RefSeq titles: "... hemoglobin subunit beta (HBB), mRNA"
  if (!gene && product) {
    const parenMatch = product.match(/\(([A-Za-z0-9_\-]{2,14})\)/);
    if (parenMatch) gene = parenMatch[1];
  }

  const finalAccession = accession || `FASTA_${index + 1}`;
  const finalGene = sanitizeLabel(gene || finalAccession, `SEQ_${index + 1}`);
  const finalProduct = product || stripped || 'FASTA coding sequence';

  return {
    gene: finalGene,
    product: finalProduct,
    accession: finalAccession,
  };
}

export function parseFasta(text) {
  if (!text || typeof text !== 'string') return [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const records = [];
  let currentHeader = null;
  let seqChunks = [];

  const flush = () => {
    if (currentHeader === null) return;
    const sequence = sanitizeDNA(seqChunks.join(''));
    if (sequence.length > 0) {
      const meta = parseFastaHeader(currentHeader, records.length);
      records.push({
        gene: meta.gene,
        product: meta.product,
        accession: meta.accession,
        frame: 1,
        sequence,
      });
    }
    currentHeader = null;
    seqChunks = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(';')) continue;
    if (trimmed.startsWith('>')) {
      flush();
      currentHeader = trimmed;
    } else if (currentHeader !== null) {
      seqChunks.push(trimmed);
    }
  }
  flush();
  return records;
}

function splitTopLevelCommas(expr) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(expr.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = expr.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function extractGenBankLocation(locationExpr, originSeq) {
  const expr = String(locationExpr || '').replace(/\s+/g, '');
  if (!expr) return '';

  if (expr.startsWith('complement(') && expr.endsWith(')')) {
    const inner = expr.slice('complement('.length, -1);
    return reverseComplement(extractGenBankLocation(inner, originSeq));
  }

  if (
    (expr.startsWith('join(') || expr.startsWith('order(')) &&
    expr.endsWith(')')
  ) {
    const openIdx = expr.indexOf('(');
    const inner = expr.slice(openIdx + 1, -1);
    return splitTopLevelCommas(inner)
      .map((part) => extractGenBankLocation(part, originSeq))
      .join('');
  }

  // Skip remote accession references like AB123456.1:1..100
  if (expr.includes(':')) return '';

  // Range: optional < / >, start, .., optional < / >, end
  const rangeMatch = expr.match(/^<?(\d+)\.\.>?(\d+)$/);
  if (rangeMatch) {
    const start1 = Number(rangeMatch[1]);
    const end1 = Number(rangeMatch[2]);
    if (!Number.isFinite(start1) || !Number.isFinite(end1) || start1 <= 0 || end1 < start1) {
      return '';
    }
    const startIdx = Math.max(0, start1 - 1);
    const endIdx = Math.min(originSeq.length, end1);
    if (startIdx >= endIdx) return '';
    return originSeq.slice(startIdx, endIdx);
  }

  // Single nucleotide position
  const singleMatch = expr.match(/^<?(\d+)$/);
  if (singleMatch) {
    const pos = Number(singleMatch[1]);
    if (pos >= 1 && pos <= originSeq.length) {
      return originSeq[pos - 1];
    }
  }

  return '';
}

function parseGenBankQualifiers(lines) {
  const qualifiers = {};
  let currentKey = null;
  let currentVal = '';

  const commit = () => {
    if (!currentKey) return;
    let cleaned = currentVal.trim();
    if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
      cleaned = cleaned.slice(1, -1);
    }
    if (!qualifiers[currentKey]) {
      qualifiers[currentKey] = cleaned.replace(/\s+/g, ' ').trim();
    }
    currentKey = null;
    currentVal = '';
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const match = trimmed.match(/^\/([A-Za-z0-9_]+)(?:=(.*))?$/);
    if (match) {
      commit();
      currentKey = match[1].toLowerCase();
      currentVal = match[2] !== undefined ? match[2] : 'true';
    } else if (currentKey) {
      // GenBank wraps qualifier values across continuation lines; DNA strings don't get spaces, prose does
      currentVal += ` ${trimmed}`;
    }
  }
  commit();
  return qualifiers;
}

function parseGenBankRecord(recordText, recordIndex) {
  const lines = recordText.replace(/\r\n?/g, '\n').split('\n');
  let accession = '';
  let version = '';
  let locusName = '';
  let definition = '';
  let section = '';
  let inDefinition = false;

  const featureLines = [];
  const originChunks = [];

  for (const line of lines) {
    if (/^LOCUS\s+/.test(line)) {
      const m = line.match(/^LOCUS\s+(\S+)/);
      if (m) locusName = m[1];
      section = 'HEADER';
      inDefinition = false;
      continue;
    }
    if (/^DEFINITION\s+/.test(line)) {
      definition = line.replace(/^DEFINITION\s+/, '').trim();
      inDefinition = true;
      continue;
    }
    if (/^ACCESSION\s+/.test(line)) {
      const m = line.match(/^ACCESSION\s+(\S+)/);
      if (m) accession = m[1];
      inDefinition = false;
      continue;
    }
    if (/^VERSION\s+/.test(line)) {
      const m = line.match(/^VERSION\s+(\S+)/);
      if (m) version = m[1];
      inDefinition = false;
      continue;
    }
    if (/^FEATURES\s+/.test(line)) {
      section = 'FEATURES';
      inDefinition = false;
      continue;
    }
    if (/^ORIGIN(\s|$)/.test(line)) {
      section = 'ORIGIN';
      inDefinition = false;
      continue;
    }
    if (/^\/\//.test(line.trim())) {
      break;
    }
    if (inDefinition && /^\s{2,}/.test(line)) {
      definition += ` ${line.trim()}`;
      continue;
    }
    if (/^[A-Z]/.test(line)) {
      inDefinition = false;
      if (section === 'FEATURES') section = 'OTHER';
    }

    if (section === 'FEATURES') {
      featureLines.push(line);
    } else if (section === 'ORIGIN') {
      originChunks.push(line);
    }
  }

  const originSeq = sanitizeDNA(originChunks.join(''));
  if (!originSeq) return [];

  const finalAcc = version || accession || locusName || `GB_${recordIndex + 1}`;
  const genes = [];

  // Parse CDS blocks inside FEATURES (standard feature key starts at col 5, qualifier at col 21)
  let i = 0;
  while (i < featureLines.length) {
    const line = featureLines[i];
    const featMatch = line.match(/^ {5}([A-Za-z0-9_'*\-]+)\s+(\S.*)$/);
    if (!featMatch) {
      i++;
      continue;
    }
    const featType = featMatch[1];
    let locationExpr = featMatch[2].trim();
    const qualLines = [];
    i++;

    while (i < featureLines.length) {
      const next = featureLines[i];
      if (/^ {5}[A-Za-z0-9_'*\-]+\s+\S/.test(next)) break;
      const trimmed = next.trim();
      if (!trimmed) {
        i++;
        continue;
      }
      if (qualLines.length === 0 && !trimmed.startsWith('/')) {
        locationExpr += trimmed;
      } else {
        qualLines.push(next);
      }
      i++;
    }

    if (featType !== 'CDS') continue;
    const sequence = extractGenBankLocation(locationExpr, originSeq);
    if (sequence.length < 3) continue;

    const quals = parseGenBankQualifiers(qualLines);
    const codonStart = Number(quals.codon_start);
    const frame = codonStart === 2 || codonStart === 3 ? codonStart : 1;
    const geneName = sanitizeLabel(
      quals.gene || quals.locus_tag || quals.protein_id || `${finalAcc}_CDS${genes.length + 1}`,
      `CDS_${genes.length + 1}`
    );
    const product = quals.product || definition || `CDS ${locationExpr.slice(0, 48)}`;

    genes.push({
      gene: geneName,
      product,
      accession: quals.protein_id || finalAcc,
      frame,
      sequence,
    });
  }

  if (genes.length > 0) return genes;

  // Fallback when no CDS features are present
  return [
    {
      gene: sanitizeLabel(locusName || finalAcc, `GB_${recordIndex + 1}`),
      product: definition || 'GenBank nucleotide sequence',
      accession: finalAcc,
      frame: 1,
      sequence: originSeq,
    },
  ];
}

export function parseGenBank(text) {
  if (!text || typeof text !== 'string') return [];
  const records = text.replace(/\r\n?/g, '\n').split(/\n\/\/(?:\s|$)/);
  const allGenes = [];
  records.forEach((rec, idx) => {
    if (!rec.trim()) return;
    allGenes.push(...parseGenBankRecord(rec, idx));
  });
  return allGenes;
}

export function parseRawDNA(text, label = 'CUSTOM_DNA') {
  if (!text || typeof text !== 'string') return [];
  const trimmed = text.trim();
  // If user pasted a single FASTA block into raw box, drop its header line before sanitizing
  const body = trimmed.startsWith('>') ? trimmed.split(/\r?\n/).slice(1).join('') : trimmed;
  const sequence = sanitizeDNA(body);
  if (!sequence) return [];
  const gene = sanitizeLabel(label, 'CUSTOM_DNA');
  return [
    {
      gene,
      product: `Custom DNA sequence (${sequence.length} bp)`,
      accession: 'CUSTOM',
      frame: 1,
      sequence,
    },
  ];
}

async function gunzipBlock(blockBytes) {
  if (typeof DecompressionStream === 'function') {
    const stream = new Blob([blockBytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
    const out = new Uint8Array(total);
    let pos = 0;
    for (const chunk of chunks) {
      out.set(chunk, pos);
      pos += chunk.byteLength;
    }
    return out;
  }

  // Fallback for Node test environments without global DecompressionStream
  const modName = 'node:zlib';
  const zlib = await import(modName);
  const buf = zlib.gunzipSync(blockBytes);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function concatUint8Arrays(chunks) {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function readAscii(bytes, start, length) {
  let out = '';
  for (let i = 0; i < length; i++) {
    const b = bytes[start + i];
    if (b === 0) break;
    out += String.fromCharCode(b);
  }
  return out;
}

function computeBamHeaderEnd(bytes) {
  if (bytes.byteLength < 8) return -1;
  if (bytes[0] !== 0x42 || bytes[1] !== 0x41 || bytes[2] !== 0x4d || bytes[3] !== 0x01) {
    return -1;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lText = view.getInt32(4, true);
  if (lText < 0) return -1;
  let pos = 8 + lText;
  if (pos + 4 > bytes.byteLength) return -1;
  const nRef = view.getInt32(pos, true);
  if (nRef < 0) return -1;
  pos += 4;
  for (let i = 0; i < nRef; i++) {
    if (pos + 4 > bytes.byteLength) return -1;
    const lName = view.getInt32(pos, true);
    pos += 4 + lName + 4;
    if (lName < 0 || pos > bytes.byteLength) return -1;
  }
  return pos;
}

function findBgzfBlockSize(bytes, offset) {
  if (offset + 12 > bytes.byteLength) return -1;
  if (bytes[offset] !== 0x1f || bytes[offset + 1] !== 0x8b || bytes[offset + 2] !== 0x08) {
    return -1;
  }
  const flg = bytes[offset + 3];
  if ((flg & 0x04) === 0) return -1; // FEXTRA required for BGZF BC subfield
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const xlen = view.getUint16(offset + 10, true);
  const extraStart = offset + 12;
  const extraEnd = extraStart + xlen;
  if (extraEnd > bytes.byteLength) return -1;

  let sub = extraStart;
  while (sub + 4 <= extraEnd) {
    const si1 = bytes[sub];
    const si2 = bytes[sub + 1];
    const slen = view.getUint16(sub + 2, true);
    if (si1 === 66 && si2 === 67 && slen === 2 && sub + 6 <= extraEnd) {
      const bsize = view.getUint16(sub + 4, true);
      return bsize + 1;
    }
    sub += 4 + slen;
  }
  return -1;
}

function buildConsensusFromReads(reads) {
  if (reads.length === 0) return '';
  if (reads.length === 1) return reads[0].seq.slice(0, BAM_MAX_CONSENSUS_BP);

  const mapped = reads.filter((r) => r.pos >= 0);
  if (mapped.length > 0) {
    const minPos = Math.min(...mapped.map((r) => r.pos));
    const maxEnd = Math.max(...mapped.map((r) => r.pos + r.seq.length));
    const span = maxEnd - minPos;

    if (span > 0 && span <= BAM_CONSENSUS_SPAN_LIMIT) {
      // Majority-vote pileup consensus over clean ATCG bases
      const counts = Array.from({ length: span }, () => [0, 0, 0, 0]);
      for (const read of mapped) {
        const rel = read.pos - minPos;
        for (let i = 0; i < read.seq.length; i++) {
          const baseIdx = BASE_TO_INDEX[read.seq[i]];
          if (baseIdx !== undefined && rel + i < span) {
            counts[rel + i][baseIdx]++;
          }
        }
      }
      let consensus = '';
      for (let col = 0; col < span && consensus.length < BAM_MAX_CONSENSUS_BP; col++) {
        const c = counts[col];
        const total = c[0] + c[1] + c[2] + c[3];
        if (total === 0) continue;
        let bestIdx = 0;
        if (c[1] > c[bestIdx]) bestIdx = 1;
        if (c[2] > c[bestIdx]) bestIdx = 2;
        if (c[3] > c[bestIdx]) bestIdx = 3;
        consensus += INDEX_TO_BASE[bestIdx];
      }
      if (consensus.length > 0) return consensus;
    }
  }

  // Fallback for sparse or unmapped reads: concatenate up to playable cap
  let combined = '';
  for (const read of reads) {
    combined += read.seq;
    if (combined.length >= BAM_MAX_CONSENSUS_BP) break;
  }
  return combined.slice(0, BAM_MAX_CONSENSUS_BP);
}

export async function parseBam(arrayBuffer) {
  if (!arrayBuffer) throw new Error('BAM buffer is empty.');
  const bytes = arrayBuffer instanceof Uint8Array
    ? arrayBuffer
    : ArrayBuffer.isView(arrayBuffer)
      ? new Uint8Array(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength)
      : new Uint8Array(arrayBuffer);

  if (bytes.byteLength < 12) {
    throw new Error('Invalid BAM file: file is too small.');
  }

  let uncompressed;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const chunks = [];
    let totalBytes = 0;
    let headerEnd = -1;
    let offset = 0;
    let blockCount = 0;

    while (offset < bytes.byteLength) {
      const blockSize = findBgzfBlockSize(bytes, offset);
      if (blockSize <= 0) {
        if (blockCount === 0) {
          throw new Error('Invalid BGZF header: missing BC/BSIZE subfield.');
        }
        break;
      }
      if (offset + blockSize > bytes.byteLength) {
        throw new Error('Truncated BGZF block.');
      }

      const blockBytes = bytes.subarray(offset, offset + blockSize);
      const decompressed = await gunzipBlock(blockBytes);
      blockCount++;
      offset += blockSize;

      if (decompressed.byteLength === 0) continue; // Standard BGZF EOF block
      chunks.push(decompressed);
      totalBytes += decompressed.byteLength;

      if (headerEnd === -1 && totalBytes >= 8) {
        const merged = concatUint8Arrays(chunks);
        headerEnd = computeBamHeaderEnd(merged);
        if (headerEnd >= 0 && merged.byteLength - headerEnd >= BAM_MAX_ALIGNMENT_BYTES) {
          uncompressed = merged;
          break;
        }
      } else if (headerEnd >= 0 && totalBytes - headerEnd >= BAM_MAX_ALIGNMENT_BYTES) {
        break;
      }
    }

    if (!uncompressed) {
      uncompressed = concatUint8Arrays(chunks);
    }
  } else if (
    bytes[0] === 0x42 &&
    bytes[1] === 0x41 &&
    bytes[2] === 0x4d &&
    bytes[3] === 0x01
  ) {
    // Allow raw uncompressed BAM\x01 stream as graceful fallback
    uncompressed = bytes;
  } else {
    throw new Error('Invalid BAM file: expected BGZF gzip header.');
  }

  if (uncompressed.byteLength < 8) {
    throw new Error('Invalid BAM payload: truncated header.');
  }
  if (
    uncompressed[0] !== 0x42 ||
    uncompressed[1] !== 0x41 ||
    uncompressed[2] !== 0x4d ||
    uncompressed[3] !== 0x01
  ) {
    throw new Error('Invalid BAM magic bytes: expected "BAM\\x01".');
  }

  const view = new DataView(uncompressed.buffer, uncompressed.byteOffset, uncompressed.byteLength);
  const lText = view.getInt32(4, true);
  let pos = 8 + lText;
  if (lText < 0 || pos + 4 > uncompressed.byteLength) {
    throw new Error('Invalid BAM header text length.');
  }

  const nRef = view.getInt32(pos, true);
  pos += 4;
  if (nRef < 0) {
    throw new Error('Invalid BAM reference count.');
  }

  const refs = [];
  for (let i = 0; i < nRef; i++) {
    if (pos + 4 > uncompressed.byteLength) {
      throw new Error('Truncated BAM reference dictionary.');
    }
    const lName = view.getInt32(pos, true);
    pos += 4;
    if (lName < 0 || pos + lName + 4 > uncompressed.byteLength) {
      throw new Error('Truncated BAM reference entry.');
    }
    const name = readAscii(uncompressed, pos, lName);
    pos += lName;
    const length = view.getInt32(pos, true);
    pos += 4;
    refs.push({ name: name || `REF_${i + 1}`, length });
  }

  const alignmentsStart = pos;
  const groups = new Map(); // refKey -> { refName, refLength, reads: [] }
  const maxEndOffset = Math.min(uncompressed.byteLength, alignmentsStart + BAM_MAX_ALIGNMENT_BYTES);

  while (pos + 4 <= maxEndOffset) {
    const blockSize = view.getInt32(pos, true);
    pos += 4;
    if (blockSize < 32 || pos + blockSize > uncompressed.byteLength) {
      break;
    }

    const recStart = pos;
    const refID = view.getInt32(recStart, true);
    const readPos = view.getInt32(recStart + 4, true);
    const lReadName = view.getUint8(recStart + 8);
    const nCigarOp = view.getUint16(recStart + 12, true);
    const lSeq = view.getUint32(recStart + 16, true);
    const seqStart = recStart + 32 + lReadName + nCigarOp * 4;
    const seqBytes = (lSeq + 1) >> 1;

    if (lSeq > 0 && seqStart + seqBytes <= recStart + blockSize) {
      let decoded = '';
      for (let i = 0; i < lSeq; i++) {
        const byte = uncompressed[seqStart + (i >> 1)];
        const nibble = (i & 1) === 0 ? (byte >> 4) & 0x0f : byte & 0x0f;
        const ch = BAM_SEQ_ALPHABET[nibble];
        decoded += IUPAC_TO_BASE[ch] || 'A';
      }

      const refMeta = refID >= 0 && refID < refs.length ? refs[refID] : null;
      const groupKey = refMeta ? `ref:${refID}` : 'unmapped';
      const refName = refMeta ? refMeta.name : 'UNMAPPED';

      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          refName,
          refLength: refMeta ? refMeta.length : 0,
          reads: [],
        });
      }
      groups.get(groupKey).reads.push({ pos: refMeta ? readPos : -1, seq: decoded });
    }

    pos += blockSize;
    if (pos - alignmentsStart >= BAM_MAX_ALIGNMENT_BYTES) break;
  }

  // Sort reference groups by read depth descending, keep up to 8 playable tracks
  const sortedGroups = Array.from(groups.values()).sort((a, b) => b.reads.length - a.reads.length);
  const genes = [];

  for (const group of sortedGroups.slice(0, BAM_MAX_TRACKS)) {
    const consensus = buildConsensusFromReads(group.reads);
    if (!consensus) continue;
    genes.push({
      gene: sanitizeLabel(group.refName, `BAM_${genes.length + 1}`),
      product: `BAM consensus (${group.reads.length} reads on ${group.refName})`,
      accession: group.refName,
      frame: 1,
      sequence: consensus,
    });
  }

  return genes;
}

export async function parseGenomicFile(file) {
  if (!file) throw new Error('No genomic file provided.');
  const name = String(file.name || 'sequence.txt');
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx + 1).toLowerCase() : '';
  const baseName = dotIdx >= 0 ? name.slice(0, dotIdx) : name;

  if (ext === 'bam') {
    const buffer = await file.arrayBuffer();
    return parseBam(buffer);
  }

  const text = await file.text();
  if (ext === 'fasta' || ext === 'fa' || ext === 'fna' || ext === 'ffn' || ext === 'fas') {
    return parseFasta(text);
  }
  if (ext === 'gb' || ext === 'gbk' || ext === 'genbank' || ext === 'gbff') {
    return parseGenBank(text);
  }

  // Auto-sniff .txt or unknown text formats
  const trimmed = text.trim();
  if (trimmed.startsWith('>')) {
    return parseFasta(text);
  }
  if (/^LOCUS\s+/m.test(trimmed) || /(?:^|\n)ORIGIN(?:\s|$)/.test(trimmed)) {
    return parseGenBank(text);
  }
  return parseRawDNA(text, sanitizeLabel(baseName, 'CUSTOM_DNA'));
}

export function computeSequenceStats(seq) {
  const clean = sanitizeDNA(seq);
  const lengthBp = clean.length;
  const counts = { A: 0, C: 0, G: 0, T: 0 };
  for (let i = 0; i < lengthBp; i++) {
    counts[clean[i]]++;
  }

  const pcts = {
    A: lengthBp > 0 ? Number(((counts.A / lengthBp) * 100).toFixed(1)) : 0,
    C: lengthBp > 0 ? Number(((counts.C / lengthBp) * 100).toFixed(1)) : 0,
    G: lengthBp > 0 ? Number(((counts.G / lengthBp) * 100).toFixed(1)) : 0,
    T: lengthBp > 0 ? Number(((counts.T / lengthBp) * 100).toFixed(1)) : 0,
  };

  const gcPct = lengthBp > 0
    ? Number((((counts.G + counts.C) / lengthBp) * 100).toFixed(1))
    : 0;

  const codons = Math.floor(lengthBp / 3);
  const orfCodonFreq = new Array(64).fill(0);
  let startCodons = 0;
  let stopCodons = 0;

  for (let i = 0; i + 2 < lengthBp; i += 3) {
    const c = clean.slice(i, i + 3);
    if (c === 'ATG') startCodons++;
    if (STOP_CODONS.has(c)) stopCodons++;
    const idx = (BASE_TO_INDEX[c[0]] << 4) | (BASE_TO_INDEX[c[1]] << 2) | BASE_TO_INDEX[c[2]];
    orfCodonFreq[idx]++;
  }

  const topCodons = orfCodonFreq
    .map((count, idx) => ({
      codon: ALL_CODONS[idx],
      count,
      pct: codons > 0 ? Number(((count / codons) * 100).toFixed(1)) : 0,
    }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.codon.localeCompare(b.codon))
    .slice(0, 8);

  return {
    lengthBp,
    codons,
    gcPct,
    counts,
    pcts,
    startCodons,
    stopCodons,
    orfCodonFreq,
    topCodons,
  };
}

async function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function formatNcbiError(action, err) {
  if (err && (err.name === 'AbortError' || /timeout|aborted/i.test(err.message || ''))) {
    return new Error(
      `NCBI ${action} timed out. Check your internet connection or use bundled genomes / local files.`
    );
  }
  const detail = err && err.message ? err.message : 'network unreachable';
  return new Error(
    `NCBI ${action} unavailable offline (${detail}). You can continue with bundled genomes or local FASTA/GenBank/BAM files.`
  );
}

export async function searchNCBI(query) {
  const term = String(query || '').trim();
  if (!term) return [];

  try {
    const searchUrl =
      `${NCBI_EUTILS_BASE}/esearch.fcgi?db=nuccore&term=${encodeURIComponent(term)}&retmax=10&retmode=json`;
    const searchRes = await fetchWithTimeout(searchUrl, NCBI_SEARCH_TIMEOUT_MS);
    if (!searchRes.ok) {
      throw new Error(`HTTP ${searchRes.status}`);
    }
    const searchJson = await searchRes.json();
    const idList = searchJson?.esearchresult?.idlist || [];
    if (!Array.isArray(idList) || idList.length === 0) return [];

    const summaryUrl =
      `${NCBI_EUTILS_BASE}/esummary.fcgi?db=nuccore&id=${encodeURIComponent(idList.join(','))}&retmode=json`;
    const summaryRes = await fetchWithTimeout(summaryUrl, NCBI_SEARCH_TIMEOUT_MS);
    if (!summaryRes.ok) {
      throw new Error(`HTTP ${summaryRes.status}`);
    }
    const summaryJson = await summaryRes.json();
    const result = summaryJson?.result || {};

    return idList
      .map((id) => {
        const doc = result[id];
        if (!doc) return null;
        return {
          id: String(id),
          accession: doc.caption || doc.accessionversion || String(id),
          accessionVersion: doc.accessionversion || doc.caption || String(id),
          title: doc.title || '',
          organism: doc.organism || '',
          lengthBp: Number(doc.slen) || 0,
          updateDate: doc.updatedate || '',
        };
      })
      .filter(Boolean);
  } catch (err) {
    throw formatNcbiError('search', err);
  }
}

export async function fetchNCBISequence(accession) {
  const acc = String(accession || '').trim();
  if (!acc) {
    throw new Error('Please provide a valid NCBI accession number.');
  }

  try {
    const gbUrl =
      `${NCBI_EUTILS_BASE}/efetch.fcgi?db=nuccore&id=${encodeURIComponent(acc)}&rettype=gb&retmode=text`;
    const gbRes = await fetchWithTimeout(gbUrl, NCBI_FETCH_TIMEOUT_MS);
    if (!gbRes.ok) {
      throw new Error(`HTTP ${gbRes.status}`);
    }
    const gbText = await gbRes.text();
    const parsedGb = gbText.trim().startsWith('>')
      ? parseFasta(gbText)
      : parseGenBank(gbText);
    if (parsedGb.length > 0) return parsedGb;

    // Fallback to FASTA efetch if GenBank text contained no usable CDS/ORIGIN
    const faUrl =
      `${NCBI_EUTILS_BASE}/efetch.fcgi?db=nuccore&id=${encodeURIComponent(acc)}&rettype=fasta&retmode=text`;
    const faRes = await fetchWithTimeout(faUrl, NCBI_FETCH_TIMEOUT_MS);
    if (!faRes.ok) {
      throw new Error(`HTTP ${faRes.status}`);
    }
    const faText = await faRes.text();
    const parsedFa = parseFasta(faText);
    if (parsedFa.length > 0) return parsedFa;

    throw new Error(`No playable nucleotide sequence found for ${acc}.`);
  } catch (err) {
    if (err && /No playable nucleotide sequence/.test(err.message || '')) {
      throw err;
    }
    throw formatNcbiError(`fetch (${acc})`, err);
  }
}

export function applyGenomeToState(state, genomeOrGenes) {
  if (!state || !Array.isArray(state.tracks)) {
    throw new Error('applyGenomeToState requires a valid application state with tracks.');
  }

  let genomeId = 'custom';
  let rawGenes = [];

  if (typeof genomeOrGenes === 'string') {
    const found = BUNDLED_GENOMES[genomeOrGenes];
    if (!found) {
      throw new Error(`Unknown bundled genome id: ${genomeOrGenes}`);
    }
    genomeId = found.id;
    rawGenes = found.genes;
  } else if (Array.isArray(genomeOrGenes)) {
    genomeId = 'custom';
    rawGenes = genomeOrGenes;
  } else if (genomeOrGenes && Array.isArray(genomeOrGenes.genes)) {
    genomeId = genomeOrGenes.id || 'custom';
    rawGenes = genomeOrGenes.genes;
  } else {
    throw new Error('Invalid genome or gene array passed to applyGenomeToState.');
  }

  const normalizedGenes = rawGenes
    .map((g, idx) => {
      const sequence = sanitizeDNA(g?.sequence || '');
      if (!sequence) return null;
      return {
        gene: g.gene || `GENE_${idx + 1}`,
        product: g.product || 'Loaded coding sequence',
        accession: g.accession || 'CUSTOM',
        frame: g.frame === 2 || g.frame === 3 ? g.frame : 1,
        sequence,
      };
    })
    .filter(Boolean);

  state.genomeId = genomeId;
  state.loadedGenes = normalizedGenes.map((g) => ({ ...g }));

  const enabledCount = Math.min(4, normalizedGenes.length);
  for (let id = 0; id < Math.min(8, state.tracks.length); id++) {
    const track = state.tracks[id];
    if (!track) continue;
    if (id < normalizedGenes.length) {
      const g = normalizedGenes[id];
      track.gene = g.gene;
      track.product = g.product;
      track.sequence = g.sequence;
      track.wildTypeSequence = g.sequence;
      track.loopStart = 0;
      track.loopEnd = g.sequence.length;
      track.playheadBase = 0;
      track.loopCount = 0;
      track.enabled = id < enabledCount;
    } else {
      track.gene = `GENE_${id + 1}`;
      track.product = 'Unloaded coding sequence';
      track.sequence = '';
      track.wildTypeSequence = '';
      track.loopStart = 0;
      track.loopEnd = 0;
      track.playheadBase = 0;
      track.loopCount = 0;
      track.enabled = false;
    }
  }

  return state;
}

export { sanitizeDNA, reverseComplement };
