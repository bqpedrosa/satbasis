import { describe, expect, it } from "vitest";
import { parseCsv } from "./parse-csv";

describe("parseCsv", () => {
  it("parses comma-separated rows into fields", () => {
    expect(parseCsv("a,b,c\n1,2,3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("keeps a quoted delimiter inside one field", () => {
    expect(parseCsv('a,"b,c",d')).toEqual([["a", "b,c", "d"]]);
  });

  it("unescapes a doubled quote", () => {
    expect(parseCsv('"a""b",c')).toEqual([['a"b', "c"]]);
  });

  it("keeps a newline inside a quoted field", () => {
    expect(parseCsv('"line1\nline2",x')).toEqual([["line1\nline2", "x"]]);
  });

  it("strips a leading BOM", () => {
    expect(parseCsv("\uFEFFa,b")).toEqual([["a", "b"]]);
  });

  it("splits CRLF rows", () => {
    expect(parseCsv("a,b\r\nc,d")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("keeps a trailing empty field", () => {
    expect(parseCsv("a,b,")).toEqual([["a", "b", ""]]);
  });

  it("does not coerce numeric-looking fields", () => {
    expect(parseCsv("0.00063331,042")).toEqual([["0.00063331", "042"]]);
  });

  it("honours a custom delimiter", () => {
    expect(parseCsv("a;b;c", { delimiter: ";" })).toEqual([["a", "b", "c"]]);
  });

  it("returns no rows for empty input", () => {
    expect(parseCsv("")).toEqual([]);
  });

  it("keeps a blank line as an empty row", () => {
    expect(parseCsv("a,b\n\nc,d")).toEqual([["a", "b"], [""], ["c", "d"]]);
  });

  it("keeps a trailing newline as an empty row", () => {
    expect(parseCsv("a,b\n")).toEqual([["a", "b"], [""]]);
  });
});
