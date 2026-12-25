# SYNTHא

**Live App:** https://illsound-cmd.github.io/synth-aleph/

**SYNTHא** is a zero-dependency, offline-capable web synthesizer and genomic audio workstation built as a real 6-face 3D blueprint cube. Inspired by Giorgio Sancristoforo's *Genoma* and 2018 JRC *Phonosomic Code* research, it turns real DNA sequences into evolving polyrhythmic music, hybrid synthesis modulation, and live 3D molecular visuals.

## 6-Face 3D Cube Architecture

| Face | Key | Module |
| --- | --- | --- |
| **GENOME** | `[1]` | Load bundled genomes, local `.fasta` / `.gb` / `.bam` files, or NCBI sequences; inspect the base-4 Phonosomic math (`A=0, C=1, G=2, T=3`, `ATG = 14`, complement `63 − V`), audition the 8×8 codon matrix, and apply live mutations (SNP, Complement, Rev-Comp, Frameshift). |
| **SEQUENCES** | `[2]` | 8-track polyrhythmic sequencer with independent gene loop lengths, step divisions, probability, duration, 9 polyphony modes, and the orbital **3D Harmonic Space**. |
| **SYNTH LAB** | `[3]` | Hybrid bio-modular synthesizer with dual morphing wavetable OSC A, FM + wavefold OSC B, sub oscillator, drop-in `.WAV` granular cloud feeding a 6-band modal resonator, dual Series/Parallel filters, SVG ADSR envelopes, 3× LFOs, 6-slot DNA Mod Matrix, 8 presets, and live Scope/FFT. |
| **DNA 3D** | `[4]` | Real-time 3D point-cloud double helix with multiple camera flight modes and live frequency/triplet callouts. |
| **MIXER** | `[5]` | 8-channel mixer with FX inserts, Aux A/B sends/returns, WebMIDI routing, Master Stereo EQ/Limiter, and logarithmic dB segmented VU meters. |
| **RECORDER** | `[6]` | 10-track multitrack audio recorder with non-destructive trimming/editing, per-track EQ, BPM-locked bounce, Studio 24-bit / CD / Schism Tracker 16-, 12-, and 8-bit `.WAV` export, and SMF Type-1 `.MID` export. |

## Interaction Modes

- **Settled Cube Mode (default):** Active face renders flat in crisp native 2D for effortless precision clicks and slider drags, framed by the live 3D blueprint wireframe cage.
- **3D Face Turns:** Switch faces via `[1]`–`[6]` tabs, keys `1`–`6`, or the floating `◀ ▶ ▲ ▼` edge arrows.
- **Live 3D Orbit (`3D [0]` / `0` / `Tab`):** Pull back to orbit all 6 live faces in CSS 3D space, scroll to zoom, click any face to enter, or click **`✕ ESC`** / press `Esc` to exit.
- **Wide Mode (`⤢ WIDE` / `W`):** Sticky full-width editing across face switches.

## Keyboard Shortcuts

- `Space` — Play / Stop transport
- `1`–`6` — Rotate to cube face
- `0` / `Tab` — Toggle Live 3D Cube Orbit
- `W` — Toggle sticky Wide Mode
- `R` — Toggle recording
- `M` — Apply SNP mutation to selected track
- `Esc` — Close tutorial / exit Orbit / exit Wide Mode

## Local Development

Zero npm dependencies are required. Use Node.js (for tests and bundling) and any static HTTP server:

```bash
# Run unit tests (29/29)
node --test tests/*.test.mjs

# Rebuild the self-contained single-file offline bundle
node scripts/bundle.mjs

# Serve locally
python3 -m http.server 8080 --directory dist
```

The GitHub Pages site serves `docs/index.html` (an exact copy of `dist/synth-aleph.html`) with `.nojekyll` enabled.

## Credits

Concept inspired by Giorgio Sancristoforo's *Genoma* and his 2018 JRC *Phonosomic Code* base-4 DNA sonification research.
