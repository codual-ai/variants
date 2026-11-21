import { Check, Flame, X } from "lucide-react";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Region } from "../../src/index.js";
import {
  BENEFITS,
  CTA_TOP,
  DESIGNS,
  HEIGHT,
  type Layout,
  PALETTES,
  type Palette,
  SIDE,
  TILE_COLORS,
  TILE_DETAILS,
  WIDTH,
} from "./mock-designs.js";
import { CloseRow, Cta, HeroChip, PlanColumn, PlanRow, Ring, StatusBar, Title } from "./mock-parts.js";

/** Where the parts sit, in screen pixels, for the Selector. */
type Box = readonly [y: number, height: number];

interface Parts {
  readonly header: Box;
  readonly benefits: Box;
  readonly plans: Box;
  readonly cta: Box;
}

/** The Acme Habits paywall as an SVG picture, with the boxes of its parts. */
export function mockScreen(designId: string, platform: "ios" | "android") {
  const design = DESIGNS[designId] ?? { layout: "list", palette: PALETTES.warm };
  const top = platform === "android" ? 40 : 54;
  const { body, parts } = LAYOUTS[design.layout](design.palette, top);
  const svg = renderToStaticMarkup(
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH * 2}
      height={HEIGHT * 2}
      fontFamily="system-ui, sans-serif"
    >
      <title>Acme Plus paywall</title>
      <rect width={WIDTH} height={HEIGHT} fill={design.palette.background} />
      {body}
      <StatusBar
        platform={platform}
        ink={design.layout === "hero" ? design.palette.heroInk : design.palette.ink}
      />
    </svg>,
  );
  return { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, regions: regionsOf(parts) };
}

function regionsOf(parts: Parts): readonly Region[] {
  const labels = { header: "Header", benefits: "Benefits", plans: "Plans", cta: "Buy button" } as const;
  return (Object.keys(labels) as (keyof Parts)[]).map((id) => {
    const [y, height] = parts[id];
    return {
      id,
      label: labels[id],
      rect: {
        x: SIDE / WIDTH - 0.01,
        y: y / HEIGHT,
        width: 1 - (2 * SIDE) / WIDTH + 0.02,
        height: height / HEIGHT,
      },
    };
  });
}

const LAYOUTS: Readonly<
  Record<Layout, (palette: Palette, top: number) => { body: ReactElement; parts: Parts }>
> = {
  list: (p, top) => ({
    body: (
      <>
        <CloseRow p={p} top={top} />
        <rect x={SIDE} y={top + 50} width={58} height={58} rx={17} fill={p.accent} />
        <Flame x={SIDE + 15} y={top + 65} size={28} color={p.onAccent} />
        <Title p={p} y={top + 160} />
        {BENEFITS.map(([Icon, name, detail], index) => {
          const y = top + 212 + index * 57;
          return (
            <g key={name}>
              <rect x={SIDE} y={y} width={42} height={42} rx={13} fill={p.tint} />
              <Icon x={SIDE + 11} y={y + 11} size={20} color={p.accent} />
              <text x={SIDE + 56} y={y + 18} fontSize={16} fontWeight={600} fill={p.ink}>
                {name}
              </text>
              <text x={SIDE + 56} y={y + 37} fontSize={13.5} fill={p.soft}>
                {detail}
              </text>
            </g>
          );
        })}
        <PlanColumn p={p} top={578} />
        <Cta p={p} />
      </>
    ),
    parts: { header: [top + 44, 156], benefits: [top + 206, 234], plans: [572, 146], cta: [CTA_TOP - 6, 92] },
  }),
  hero: (p) => ({
    body: (
      <>
        <defs>
          <radialGradient id="hero" cx="50%" cy="0%" r="110%">
            <stop offset="0" stopColor={p.heroTop} />
            <stop offset="1" stopColor={p.heroBottom} />
          </radialGradient>
        </defs>
        <rect width={WIDTH} height={350} fill="url(#hero)" />
        <circle cx={38} cy={78} r={16} fill={p.heroInk} fillOpacity={0.22} />
        <X x={30} y={70} size={16} color={p.heroInk} />
        {[98, 74, 50].map((radius, index) => (
          <Ring key={radius} radius={radius} share={[0.78, 0.62, 0.88][index] ?? 0.7} p={p} />
        ))}
        <Flame x={180} y={185} size={30} color={p.heroInk} />
        <HeroChip p={p} x={20} y={206} title="42-day streak" detail="Personal best" />
        <HeroChip p={p} x={WIDTH - 18 - 150} y={118} title="Morning walk" detail="Done · 7:12 am" />
        <Title p={p} y={404} />
        {BENEFITS.map(([, name], index) => {
          const x = SIDE + (index % 2) * 171;
          const y = 452 + Math.floor(index / 2) * 32;
          return (
            <g key={name}>
              <circle cx={x + 10} cy={y + 10} r={10} fill={p.tint} />
              <Check x={x + 4} y={y + 4} size={12} strokeWidth={3} color={p.accent} />
              <text x={x + 28} y={y + 15} fontSize={14.5} fontWeight={500} fill={p.ink}>
                {name}
              </text>
            </g>
          );
        })}
        <PlanRow p={p} />
        <Cta p={p} />
      </>
    ),
    parts: { header: [0, 444], benefits: [446, 66], plans: [606, 110], cta: [CTA_TOP - 6, 92] },
  }),
  tiles: (p, top) => ({
    body: (
      <>
        <CloseRow p={p} top={top} />
        <Title p={p} y={top + 90} />
        {BENEFITS.map(([Icon, name], index) => {
          const x = SIDE + (index % 2) * 176;
          const y = top + 140 + Math.floor(index / 2) * 160;
          return (
            <g key={name}>
              <rect x={x} y={y} width={166} height={150} rx={22} fill={TILE_COLORS[index]} />
              <rect x={x + 16} y={y + 16} width={38} height={38} rx={12} fill="#ffffff" fillOpacity={0.75} />
              <Icon x={x + 25} y={y + 25} size={19} color={p.accent} />
              <text x={x + 16} y={y + 112} fontSize={15.5} fontWeight={650} fill="#2b211b">
                {name}
              </text>
              <text x={x + 16} y={y + 132} fontSize={12} fill="#2b211b" fillOpacity={0.7}>
                {TILE_DETAILS[index]}
              </text>
            </g>
          );
        })}
        <PlanRow p={p} />
        <Cta p={p} />
      </>
    ),
    parts: { header: [top + 48, 82], benefits: [top + 134, 322], plans: [606, 110], cta: [CTA_TOP - 6, 92] },
  }),
  compare: (p, top) => ({
    body: (
      <>
        <CloseRow p={p} top={top} />
        <Title p={p} y={top + 100} centered />
        <rect
          x={SIDE}
          y={top + 150}
          width={WIDTH - 2 * SIDE}
          height={224}
          rx={18}
          fill={p.card}
          stroke={p.line}
        />
        <rect
          x={WIDTH - SIDE - 76}
          y={top + 150}
          width={76}
          height={224}
          fill={p.accent}
          fillOpacity={0.07}
        />
        {[
          ["", "Free", "Plus"],
          ["Habits", "3", "∞"],
          ["Streak protection", "–", "✓"],
          ["Weekly insights", "–", "✓"],
          ["Smart reminders", "Basic", "✓"],
        ].map(([name, free, plus], row) => {
          const y = top + 150 + (row === 0 ? 26 : 40 + (row - 1) * 46 + 28);
          return (
            <g key={name || "head"} fontSize={row === 0 ? 11.5 : 14.5} fontWeight={row === 0 ? 700 : 500}>
              <text x={SIDE + 16} y={y} fill={p.ink}>
                {name}
              </text>
              <text x={WIDTH - SIDE - 111} y={y} fill={p.soft} textAnchor="middle">
                {free}
              </text>
              <text x={WIDTH - SIDE - 38} y={y} fill={p.accent} textAnchor="middle">
                {plus}
              </text>
            </g>
          );
        })}
        <PlanColumn p={p} top={578} />
        <Cta p={p} />
      </>
    ),
    parts: { header: [top + 60, 84], benefits: [top + 146, 232], plans: [572, 146], cta: [CTA_TOP - 6, 92] },
  }),
};
