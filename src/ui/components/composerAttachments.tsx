import { useEffect, useRef, useState, type DragEvent } from 'react';

import { FileImage, FileSpreadsheet, FileText, Paperclip, X } from 'lucide-react';

import {
  attachmentError,
  attachmentImageType,
  attachmentTotalError,
  attachmentExtensions,
  maxAttachments,
  maxTotalAttachmentBytes,
} from '../../shared/attachments.ts';
import { useChatError } from './chatError.tsx';
import { Action } from './actions.tsx';

export interface AttachmentDraft {
  files: Array<File>;
  setFiles: (files: Array<File>) => void;
}

export function useAttachmentControls(draft: AttachmentDraft, pending: boolean) {
  const picker = useRef<HTMLInputElement>(null);
  const reportError = useChatError();
  const [dragging, setDragging] = useState(false);

  const add = (files: FileList | Array<File>) => {
    if (pending) return;

    const next = [...draft.files];
    let bytes = next.reduce((total, file) => total + file.size, 0);
    const errors = [];

    for (const file of Array.from(files)) {
      const invalid = selectionError(file, next.length, bytes);

      if (invalid) errors.push(`${file.name}: ${invalid}`);
      else {
        next.push(file);
        bytes += file.size;
      }
    }

    if (errors.length) reportError?.(errors.join(' '));
    draft.setFiles(next);
  };

  const dropHandlers = {
    onDragOver(event: DragEvent) {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = pending ? 'none' : 'copy';
      setDragging(!pending);
    },
    onDragLeave(event: DragEvent) {
      if (
        !(event.relatedTarget instanceof Node) ||
        !event.currentTarget.contains(event.relatedTarget)
      )
        setDragging(false);
    },
    onDrop(event: DragEvent) {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      setDragging(false);
      add(event.dataTransfer.files);
    },
  };

  return { picker, dragging, add, dropHandlers };
}

function selectionError(file: File, count: number, bytes: number) {
  if (count >= maxAttachments) return 'Attach up to three files.';
  if (bytes + file.size > maxTotalAttachmentBytes) return attachmentTotalError;
  return attachmentError(file.name, file.size);
}

export function AttachmentPicker({
  controls,
  pending,
}: {
  controls: ReturnType<typeof useAttachmentControls>;
  pending: boolean;
}) {
  return (
    <>
      <input
        ref={controls.picker}
        type="file"
        hidden
        multiple
        accept={attachmentExtensions.join(',')}
        onChange={(event) => {
          if (event.currentTarget.files?.length) controls.add(event.currentTarget.files);
          event.currentTarget.value = '';
        }}
      />
      <Action
        label="Attach files"
        icon={Paperclip}
        iconOnly
        className="shrink-0 [&>span]:hidden"
        disabled={pending}
        onClick={() => controls.picker.current?.click()}
      />
    </>
  );
}

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;

  const megabytes = bytes >= 1024 * 1024;
  const size = bytes / (megabytes ? 1024 * 1024 : 1024);

  return `${Number(size.toFixed(1))} ${megabytes ? 'MiB' : 'KiB'}`;
}

function ImagePreview({ file }: { file: File }) {
  const [preview, setPreview] = useState<{ file: File; url: string }>();

  useEffect(() => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === 'string') setPreview({ file, url: reader.result });
    };
    reader.readAsDataURL(file);

    return () => reader.abort();
  }, [file]);

  if (preview?.file !== file) return <FileImage size={20} />;

  return (
    <img
      alt=""
      src={preview.url}
      onError={() => setPreview(undefined)}
      className="size-full rounded-[inherit] object-cover"
    />
  );
}

function AttachmentIcon({ file, type }: { file: File; type: string }) {
  if (attachmentImageType(file.name)) return <ImagePreview file={file} />;
  if (type === 'CSV') return <FileSpreadsheet size={20} className="text-success" />;

  return <FileText size={20} className={type === 'PDF' ? 'text-error' : 'text-primary'} />;
}

export function AttachmentList({ draft, pending }: { draft: AttachmentDraft; pending: boolean }) {
  if (!draft.files.length) return null;

  return (
    <ul
      aria-label="Attached files"
      className="@container mb-2 flex max-h-[35dvh] flex-wrap gap-2 overflow-y-auto"
    >
      {draft.files.map((file, index) => {
        const type = file.name.slice(file.name.lastIndexOf('.') + 1).toUpperCase();

        return (
          <li
            key={index}
            className="flex w-full min-w-0 items-center rounded-[1rem] border border-base-content/10 bg-base-100 py-1.5 pr-1 pl-2 @min-[40rem]:max-w-64 @min-[40rem]:flex-1"
          >
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-[0.65rem] bg-base-300 text-muted"
            >
              <AttachmentIcon file={file} type={type} />
            </span>
            <div className="ml-2.5 min-w-0 flex-1">
              <p className="truncate text-sm font-semibold leading-5" title={file.name}>
                {file.name}
              </p>
              <p className="text-xs text-muted">
                {type} · {fileSize(file.size)}
              </p>
            </div>
            <Action
              label={`Remove ${file.name}`}
              icon={X}
              iconOnly
              className="shrink-0 rounded-full! focus-visible:-outline-offset-2 [&>span]:hidden [&>svg]:size-4"
              disabled={pending}
              onClick={() =>
                draft.setFiles(draft.files.filter((_, position) => position !== index))
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
