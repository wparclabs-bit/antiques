import { describe, expect, test } from "vitest";

// ---------------------------------------------------------------------------
// The flat export (Owner request, 2026-11-16): every backup piece folder
// flattened into ONE folder where every file carries the piece's readable
// Indonesian title — the first line of its .txt record — plus the photo's
// position number. Pure mapping, like the backup plan: the command shell
// reads the disk, copies the bytes, and this module decides the names.
// ---------------------------------------------------------------------------

import { buildFlatExport, flatTitle } from "@/lib/export/flat";

function piece(folder: string, files: string[], title: string | null) {
  return { folder, files, title };
}

describe("flatTitle", () => {
  test("keeps a readable title untouched", () => {
    expect(flatTitle("Bingkai Ukir Besar Mahoni Tua")).toBe(
      "Bingkai Ukir Besar Mahoni Tua"
    );
  });

  test("trims the record's surrounding whitespace", () => {
    expect(flatTitle("  Cermin Jendela Madura  ")).toBe("Cermin Jendela Madura");
  });

  test("replaces file-unsafe characters with spaces and collapses the gaps", () => {
    // Windows forbids \ / : * ? " < > | in file names — an Indonesian title
    // that happens to carry one still reads naturally afterwards.
    expect(flatTitle('Kursi/Sofa: "Baru"? <>|*')).toBe("Kursi Sofa Baru");
  });

  test("strips trailing dots (Windows silently drops them anyway)", () => {
    expect(flatTitle("Meja Konsul.")).toBe("Meja Konsul");
  });

  test("caps the title so long piece names keep the export path short", () => {
    const long = "G".repeat(120);
    expect(flatTitle(long)).toHaveLength(80);
  });

  test("returns an empty string when nothing readable survives", () => {
    expect(flatTitle("///")).toBe("");
  });
});

describe("buildFlatExport", () => {
  test("names every file after the piece's title, keeping numbers and extensions", () => {
    const plan = buildFlatExport([
      piece(
        "bingkai-ukir-besar-mahoni-tua",
        [
          "bingkai-ukir-besar-mahoni-tua.txt",
          "bingkai-ukir-besar-mahoni-tua-1.jpg",
          "bingkai-ukir-besar-mahoni-tua-2.jpg",
        ],
        "Bingkai Ukir Besar Mahoni Tua"
      ),
    ]);
    expect(plan.files).toEqual([
      {
        source: "bingkai-ukir-besar-mahoni-tua/bingkai-ukir-besar-mahoni-tua.txt",
        name: "Bingkai Ukir Besar Mahoni Tua.txt",
      },
      {
        source:
          "bingkai-ukir-besar-mahoni-tua/bingkai-ukir-besar-mahoni-tua-1.jpg",
        name: "Bingkai Ukir Besar Mahoni Tua-1.jpg",
      },
      {
        source:
          "bingkai-ukir-besar-mahoni-tua/bingkai-ukir-besar-mahoni-tua-2.jpg",
        name: "Bingkai Ukir Besar Mahoni Tua-2.jpg",
      },
    ]);
    expect(plan.notes).toEqual([]);
  });

  test("certificate scans carry the title too", () => {
    const plan = buildFlatExport([
      piece(
        "lemari-jati",
        ["lemari-jati.txt", "lemari-jati-1.jpg", "lemari-jati-certificate.jpg"],
        "Lemari Jati"
      ),
    ]);
    expect(plan.files.map((file) => file.name)).toEqual([
      "Lemari Jati.txt",
      "Lemari Jati-1.jpg",
      "Lemari Jati-certificate.jpg",
    ]);
  });

  test("falls back to the folder name when the record is missing or empty", () => {
    const plan = buildFlatExport([
      piece("kursi-jati", ["kursi-jati.txt", "kursi-jati-1.jpg"], ""),
      piece("meja-tamu", ["meja-tamu-1.jpg"], null),
    ]);
    expect(plan.files.map((file) => file.name)).toEqual([
      "kursi-jati.txt",
      "kursi-jati-1.jpg",
      "meja-tamu-1.jpg",
    ]);
    expect(plan.notes).toHaveLength(2);
    expect(plan.notes[0]).toContain("kursi-jati");
    expect(plan.notes[1]).toContain("meja-tamu");
  });

  test("a repeated title becomes (2) for the whole second piece", () => {
    const plan = buildFlatExport([
      piece("kursi-jati", ["kursi-jati.txt", "kursi-jati-1.jpg"], "Kursi Jati"),
      piece("kursi-klasik", ["kursi-klasik.txt", "kursi-klasik-1.jpg"], "Kursi Jati"),
    ]);
    expect(plan.files.map((file) => file.name)).toEqual([
      "Kursi Jati.txt",
      "Kursi Jati-1.jpg",
      "Kursi Jati (2).txt",
      "Kursi Jati (2)-1.jpg",
    ]);
    expect(plan.notes).toHaveLength(1);
    expect(plan.notes[0]).toContain("Kursi Jati (2)");
  });

  test("unrecognized files are skipped with a note, never guessed at", () => {
    const plan = buildFlatExport([
      piece("meja-tamu", ["meja-tamu.txt", "meja-tamu-1.jpg", "catatan.md"], "Meja Tamu"),
    ]);
    expect(plan.files.map((file) => file.name)).toEqual([
      "Meja Tamu.txt",
      "Meja Tamu-1.jpg",
    ]);
    expect(plan.notes).toEqual([
      "meja-tamu/catatan.md: not a backup record, photo, or certificate — skipped",
    ]);
  });

  test("photo numbers and extensions ride along unchanged", () => {
    const plan = buildFlatExport([
      piece(
        "gantungan-baju",
        ["gantungan-baju-12.JPG", "gantungan-baju-3.png"],
        "Gantungan Baju"
      ),
    ]);
    expect(plan.files.map((file) => file.name)).toEqual([
      "Gantungan Baju-12.JPG",
      "Gantungan Baju-3.png",
    ]);
  });
});
