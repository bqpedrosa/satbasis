"use client";

import { FileUp, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type DragEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib";

type CsvDropzoneProps = {
  copyPrefix: "strikeCsv" | "coinbaseCsv";
  files: File[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (file: File) => void;
};

const readFiles = (files: FileList | null): File[] =>
  files === null ? [] : Array.from(files);

export const CsvDropzone = ({
  copyPrefix,
  files,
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
    onAddFiles(readFiles(event.dataTransfer.files));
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
            onAddFiles(readFiles(event.target.files));
            event.target.value = "";
          }}
        />
        <Label
          htmlFor={inputId}
          className="justify-center text-sm text-muted-foreground"
        >
          {t(`${copyPrefix}.dropzone`)}
        </Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="sources-csv-choose"
          onClick={() => inputRef.current?.click()}
        >
          {t(`${copyPrefix}.chooseFiles`)}
        </Button>
      </fieldset>
      {files.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <p data-testid="sources-csv-count" className="text-sm">
            {t(`${copyPrefix}.fileCount`, { count: files.length })}
          </p>
          <ul
            data-testid="sources-csv-files"
            className="flex max-h-40 flex-col gap-1 overflow-y-auto"
          >
            {files.map((file) => (
              <li
                key={file.name}
                className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-sm"
              >
                <span className="truncate">{file.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t(`${copyPrefix}.removeFile`, {
                    name: file.name,
                  })}
                  onClick={() => onRemoveFile(file)}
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
