// Shows AI answers nicely: "**bold**" becomes bold and lines starting with "* " or "- " become bullets.
// Built from React elements (no innerHTML), so text from the AI can never inject HTML.
import type { ReactNode } from "react";

/** Split "a **b** c" into text and <strong> pieces. */
function inline(text: string): ReactNode[] {
  const pieces = text.split("**");
  return pieces.map((piece, i) => (i % 2 === 1 ? <strong key={i}>{piece}</strong> : piece.replaceAll("`", "")));
}

export function SimpleMarkdown(props: { text: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];

  function flushBullets() {
    if (bullets.length === 0) return;
    blocks.push(
      <ul key={`ul${blocks.length}`} className="my-1 ml-5 list-disc space-y-0.5">
        {bullets.map((b, i) => (
          <li key={i}>{inline(b)}</li>
        ))}
      </ul>,
    );
    bullets = [];
  }

  for (const rawLine of props.text.split("\n")) {
    const line = rawLine.trim();
    const bullet = line.match(/^[*-]\s+(.*)$/);
    if (bullet) {
      bullets.push(bullet[1]);
      continue;
    }
    flushBullets();
    if (line !== "") blocks.push(<p key={`p${blocks.length}`} className="my-1">{inline(line.replace(/^#+\s*/, ""))}</p>);
  }
  flushBullets();
  return <div>{blocks}</div>;
}
