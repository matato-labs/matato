import { createPortal } from 'react-dom';
import { useRef, useState, type ComponentPropsWithoutRef } from 'react';

import Markdown, { type ExtraProps } from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { Check, Copy, Download, Eye, EyeOff, Maximize2, X } from 'lucide-react';

import {
  presentationId,
  presentationName,
  presentationPrefix,
  presentationType,
} from '../../shared/presentations.ts';
import { useChatError } from './chatError.tsx';
import { copyText } from './common.tsx';
import { Action, ActionLink } from './actions.tsx';
import { MermaidDiagram } from './mermaidDiagram.tsx';

function MarkdownPre({ node, children, ...props }: ComponentPropsWithoutRef<'pre'> & ExtraProps) {
  const code = node?.children[0];
  const fallback = <CodeBlock {...props}>{children}</CodeBlock>;

  if (
    code?.type !== 'element' ||
    code.tagName !== 'code' ||
    !Array.isArray(code.properties.className) ||
    !code.properties.className.includes('language-mermaid')
  )
    return fallback;

  const source = code.children
    .filter((child) => child.type === 'text')
    .map((child) => child.value)
    .join('');

  return <MermaidDiagram source={source}>{fallback}</MermaidDiagram>;
}

function CodeBlock({ children, ...props }: ComponentPropsWithoutRef<'pre'>) {
  const ref = useRef<HTMLPreElement>(null);
  const reportError = useChatError();
  const [status, setStatus] = useState('');

  return (
    <div className="relative">
      <div className="absolute top-1 right-1">
        <Action
          label="Copy code"
          icon={status === 'Copied' ? Check : Copy}
          iconOnly
          onClick={() => {
            copyText(ref.current?.textContent ?? '')
              .then(() => setStatus('Copied'))
              .catch(() => {
                if (!reportError) return setStatus('Copy failed');
                setStatus('');
                reportError('Could not copy code. Select and copy the code.');
              });
          }}
        />
      </div>
      <pre {...props} ref={ref}>
        {children}
      </pre>
      <span className="sr-only" role="status">
        {status}
      </span>
    </div>
  );
}

function presentedName(href: string) {
  if (!href.startsWith(presentationPrefix)) return;
  const [id, encoded, extra] = href.slice(presentationPrefix.length).split('/');
  if (!presentationId.test(id) || !encoded || extra !== undefined) return;

  try {
    const name = decodeURIComponent(encoded);
    if (presentationName.test(name)) return name;
  } catch {
    return;
  }
}

function Picture({ href, name }: { href: string; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <span className="relative block">
      <img
        src={href}
        loading="lazy"
        alt={name}
        className="max-h-96 w-full rounded-md object-contain"
      />
      <Action
        icon={Maximize2}
        iconOnly
        label={`Enlarge ${name}`}
        className="absolute right-1 top-1 bg-base-100"
        onClick={() => dialog.current?.showModal()}
      />
      {createPortal(
        <dialog
          ref={dialog}
          aria-label={name}
          className="m-auto rounded-lg bg-base-100 p-2 backdrop:bg-black/60"
        >
          <Action
            icon={X}
            iconOnly
            label="Close preview"
            className="ml-auto flex!"
            onClick={() => dialog.current?.close()}
          />
          <img
            src={href}
            alt={name}
            loading="lazy"
            className="max-h-[80dvh] max-w-[90vw] object-contain"
          />
        </dialog>,
        document.body,
      )}
    </span>
  );
}

function MediaPreview({ href, name, type }: { href: string; name: string; type: string }) {
  if (type.startsWith('image/')) return <Picture href={href} name={name} />;

  if (type.startsWith('audio/'))
    return <audio controls preload="none" aria-label={name} src={href} className="w-full" />;

  if (type.startsWith('video/'))
    return (
      <video
        controls
        playsInline
        preload="metadata"
        aria-label={name}
        src={href}
        className="max-h-96 w-full"
      />
    );

  return null;
}

function Presentation({ href, name }: { href: string; name: string }) {
  const [open, setOpen] = useState(false);
  const type = presentationType(name);
  return (
    <span className="my-2 block w-[min(30rem,65vw)] max-w-full rounded-lg bg-base-100 p-2">
      <MediaPreview href={href} name={name} type={type} />
      {type === 'text/html' && open && (
        <iframe title={name} sandbox="allow-scripts" src={href} className="h-96 w-full bg-white" />
      )}
      <span className="flex items-center gap-1">
        <span className="min-w-0 flex-1 pl-2 font-medium">{name}</span>
        {type === 'text/html' && (
          <Action
            label={open ? 'Hide preview' : 'Preview'}
            icon={open ? EyeOff : Eye}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          />
        )}
        <ActionLink
          label="Download"
          aria-label={`Download ${name}`}
          icon={Download}
          download={name}
          reloadDocument
          to={`${href}?download=1`}
        />
      </span>
    </span>
  );
}

function MarkdownLink({ href, children }: ComponentPropsWithoutRef<'a'>) {
  const name = href && presentedName(href);
  if (name && href) return <Presentation href={href} name={name} />;

  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

export function RichText({ text }: { text: string }) {
  return (
    <div className="max-w-full [&>:first-child]:mt-0 [&>:last-child]:mb-0 [&_p]:my-3 [&_ul]:my-3 [&_ol]:my-3 [&_pre]:my-3 [&_blockquote]:my-3 [&_table]:my-3 [&_h1]:mt-5 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-[650] [&_h1]:leading-[1.35] [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-[650] [&_h2]:leading-[1.35] [&_h3]:mt-5 [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-[650] [&_h3]:leading-[1.35] [&_h4]:mt-5 [&_h4]:mb-2 [&_h4]:text-base [&_h4]:font-[650] [&_h4]:leading-[1.35] [&_ul]:list-disc [&_ul]:pl-[1.4rem] [&_ol]:list-decimal [&_ol]:pl-[1.4rem] [&_li+li]:mt-1 [&_:not(pre)>code]:rounded-[0.3rem] [&_:not(pre)>code]:bg-base-200 [&_:not(pre)>code]:px-[0.3rem] [&_:not(pre)>code]:py-[0.1rem] [&_:not(pre)>code]:text-[0.85em] [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-base-200 [&_pre]:px-3 [&_pre]:pt-14 [&_pre]:pb-3 [&_pre]:text-xs [&_pre]:leading-[1.65] [&_code]:text-base-content [&_a]:text-secondary [&_a]:underline [&_a]:underline-offset-[0.15em] [&_blockquote]:rounded-lg [&_blockquote]:bg-base-200 [&_blockquote]:px-3 [&_blockquote]:py-[0.6rem] [&_blockquote]:text-muted [&_table]:block [&_table]:max-w-full [&_table]:border-collapse [&_table]:overflow-x-auto [&_tr:nth-child(even)]:bg-base-content/5 [&_th]:bg-base-content/5 [&_th]:px-2 [&_th]:py-[0.35rem] [&_th]:text-left [&_td]:px-2 [&_td]:py-[0.35rem] [&_td]:text-left">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeSanitize]}
        components={{
          pre: MarkdownPre,
          a: MarkdownLink,
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
