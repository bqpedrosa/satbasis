import Papa from "papaparse";

const BOM = 0xfeff;

export type ParseCsvOptions = {
  delimiter?: string;
};

export const parseCsv = (
  input: string,
  { delimiter = "," }: ParseCsvOptions = {},
): string[][] => {
  const text = input.charCodeAt(0) === BOM ? input.slice(1) : input;

  const { data } = Papa.parse<string[]>(text, {
    delimiter,
    header: false,
    dynamicTyping: false,
    skipEmptyLines: false,
  });

  return data;
};
