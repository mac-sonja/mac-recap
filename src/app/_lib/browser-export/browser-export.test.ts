import { crc32 as nodeCrc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inlineAssets, pngName } from "./make-file";
import { jpegPdf } from "./pdf";
import { crc32, storeZip } from "./zip";

const bytes = (text: string) => new TextEncoder().encode(text);

/** How many pages a PDF has, counted as the worker counts them: its `/Type /Page` objects. */
const pdfPageCount = (pdf: Uint8Array) => Buffer.from(pdf).toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;

/** A stored ZIP's entries, read from its central directory and local headers. */
function readZip(zip: Uint8Array): { name: string; bytes: Uint8Array; crc: number }[] {
  const buf = Buffer.from(zip);
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let at = buf.readUInt32LE(end + 16);
  return Array.from({ length: buf.readUInt16LE(end + 10) }, () => {
    const nameLength = buf.readUInt16LE(at + 28);
    const size = buf.readUInt32LE(at + 20);
    const crc = buf.readUInt32LE(at + 16);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    at += 46 + nameLength;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    return { name, bytes: new Uint8Array(buf.subarray(start, start + size)), crc };
  });
}

describe("browser export (owner 2026-12-11)", () => {
  it("zips every entry stored, with its CRC, readable back", () => {
    const entries = [
      { name: "Presentazione.pdf", bytes: bytes("%PDF fake") },
      { name: "Carosello/01.png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255]) },
      { name: "Carosello/àè.png", bytes: new Uint8Array(0) },
    ];
    expect(crc32(entries[1]!.bytes)).toBe(nodeCrc32(Buffer.from(entries[1]!.bytes)));
    const read = readZip(storeZip(entries));
    expect(read.map((e) => [e.name, [...e.bytes]])).toEqual(entries.map((e) => [e.name, [...e.bytes]]));
    expect(read.map((e) => e.crc)).toEqual(entries.map((e) => nodeCrc32(Buffer.from(e.bytes))));
  });

  it("writes a PDF with one page per JPEG, sized as Chromium prints 1920×1080 px, with a valid xref", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const page = { jpeg, pixelWidth: 3840, pixelHeight: 2160, width: 1920, height: 1080 };
    const pdf = jpegPdf([page, page, page]);
    const text = Buffer.from(pdf).toString("latin1");
    expect(pdfPageCount(pdf)).toBe(3);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/MediaBox [0 0 1440 810]");
    expect(text).toContain("/Count 3");
    expect(text).toContain("/Width 3840 /Height 2160");
    // Every xref offset points at its object.
    const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
    const rows = text.slice(xref).split("\n").slice(3, 3 + 11);
    rows.forEach((row, i) => expect(text.slice(Number(row.slice(0, 10)), Number(row.slice(0, 10)) + 10)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });

  it("puts the files in place of their tokens, and names PNGs as the worker", () => {
    expect(inlineAssets('<img src="mr-asset-0-end"><div style="background:url(mr-asset-10-end)">', ["data:a", ...Array(9).fill("x"), "data:k"])).toBe(
      '<img src="data:a"><div style="background:url(data:k)">',
    );
    expect(inlineAssets("mr-asset-3-end", [])).toBe("mr-asset-3-end");
    expect([pngName(0, 9), pngName(11, 12), pngName(0, 120)]).toEqual(["01.png", "12.png", "001.png"]);
  });
});
