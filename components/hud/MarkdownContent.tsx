"use client";

import React, { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import MermaidBlock from "./MermaidBlock";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // fallback: silent
    }
  };

  return (
    <button type="button" className="hud-markdown__copy" onClick={handleCopy} title="Copy code">
      {copied ? "copied" : "copy"}
    </button>
  );
}

function CodeBlock({ className, children }: { className?: string; children: React.ReactNode }) {
  const text = String(children).replace(/\n$/, "");
  const match = /language-(\w+)/.exec(className || "");
  const lang = match?.[1]?.toLowerCase();

  if (lang === "mermaid") {
    return <MermaidBlock chart={text} />;
  }

  return (
    <div className="hud-markdown__code-wrap">
      {lang && <span className="hud-markdown__code-lang">{lang}</span>}
      <CopyButton text={text} />
      <pre className="hud-markdown__pre">
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}

interface MarkdownContentProps {
  content: string;
  streaming?: boolean;
}

function MarkdownContentInner({ content, streaming }: MarkdownContentProps) {
  // During streaming, avoid rendering mermaid until final to prevent flicker/errors on partial syntax
  const CodeBlockWithStreaming = (props: { className?: string; children: React.ReactNode }) => {
    const text = String(props.children).replace(/\n$/, "");
    const match = /language-(\w+)/.exec(props.className || "");
    const lang = match?.[1]?.toLowerCase();
    if (lang === "mermaid") {
      if (streaming) {
        return (
          <div className="hud-mermaid hud-mermaid--loading">
            <div className="hud-mermaid__loading">Rendering diagram...</div>
            <pre className="hud-mermaid__fallback hud-mermaid__fallback--dim">{text}</pre>
          </div>
        );
      }
      return <MermaidBlock chart={text} />;
    }
    // delegate to regular CodeBlock for non-mermaid
    return <CodeBlock {...props} />;
  };

  // Recursively checks if any descendant is a block element — handles nested <p><p><code>> cases
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function containsBlock(node: any): boolean {
    if (!node?.children) return false;
    for (const child of node.children) {
      if (child.type !== "element") continue;
      if (child.tagName === "pre") return true;
      if (
        [
          "div",
          "table",
          "ul",
          "ol",
          "blockquote",
          "hr",
          "h1",
          "h2",
          "h3",
          "h4",
          "h5",
          "h6",
        ].includes(child.tagName)
      )
        return true;
      if (containsBlock(child)) return true;
    }
    return false;
  }

  return (
    <div className="hud-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // react-markdown v10 has no `inline` prop: fenced/indented code always arrives wrapped in
          // <pre>, so `code` alone is inline and block rendering happens in `pre`.
          code: ({ children }) => <code className="hud-markdown__inline-code">{children}</code>,
          a: ({ children, ...props }) => (
            <a target="_blank" rel="noopener noreferrer" {...props}>
              {children}
            </a>
          ),
          pre: ({ children }) => {
            const codeEl = React.Children.toArray(children)[0];
            if (!React.isValidElement<{ className?: string; children?: React.ReactNode }>(codeEl)) {
              return <pre className="hud-markdown__pre">{children}</pre>;
            }
            return (
              <CodeBlockWithStreaming className={codeEl.props.className}>
                {codeEl.props.children}
              </CodeBlockWithStreaming>
            );
          },
          // Fix hydration: block elements (<pre>/<div>/<table>/...) cannot be inside <p>
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          p: ({ node, children }: any) =>
            containsBlock(node) ? (
              <div className="hud-markdown__p">{children}</div>
            ) : (
              <p>{children}</p>
            ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

const MarkdownContent = memo(MarkdownContentInner);
export default MarkdownContent;
