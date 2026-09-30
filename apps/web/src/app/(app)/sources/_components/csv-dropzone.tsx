"use client";

import { FileUp, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type DragEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib";

type CsvDropzoneProps = {
  fileNames: string[];
  onAddFiles: (fileNames: string[]) => void;
  onRemoveFile: (fileName: string) => void;
};

const readFileNames = (files: FileList | null): string[] =>
  files === null ? [] : Array.from(files, (file) => file.name);

export const CsvDropzone = ({
  fileNames,
  onAddFiles,
  onRemoveFile,
}: Readonly<CsvDropzoneProps>) => {
  const t = useTranslations("Sources");
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (event: DragEvent<HTMLFieldSetElement>) => {
    event.preventDefault();
    setIsDragging(false);
    onAddFiles(readFileNames(event.dataTransfer.files));
  };

  return (
    <div className="flex flex-col gap-3">
      <fieldset
        data-testid="sources-csv-dropzone"
        data-dragging={isDragging}
        className={cn(
          "flex flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center transition-colors",
          "has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
          isDragging && "border-ring bg-muted/50",
        )}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <FileUp className="size-5 text-muted-foreground" aria-hidden="true" />
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          accept=".csv,text/csv"
          data-testid="sources-csv-input"
          className="sr-only"
          onChange={(event) => {
            onAddFiles(readFileNames(event.target.files));
            event.target.value = "";
          }}
        />
        <Label
          htmlFor={inputId}
          className="justify-center text-sm text-muted-foreground"
        >
          {t("strikeCsv.dropzone")}
        </Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="sources-csv-choose"
          onClick={() => inputRef.current?.click()}
        >
          {t("strikeCsv.chooseFiles")}
        </Button>
      </fieldset>
      {fileNames.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <p data-testid="sources-csv-count" className="text-sm">
            {t("strikeCsv.fileCount", { count: fileNames.length })}
          </p>
          <ul className="flex flex-col gap-1">
            {fileNames.map((fileName) => (
              <li
                key={fileName}
                className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-sm"
              >
                <span className="truncate">{fileName}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("strikeCsv.removeFile", { name: fileName })}
                  onClick={() => onRemoveFile(fileName)}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
