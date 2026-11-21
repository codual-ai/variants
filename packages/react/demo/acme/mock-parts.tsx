import { Flame, X } from "lucide-react";
import { CTA_TOP, type Palette, SIDE, WIDTH } from "./mock-designs.js";

export function StatusBar({ platform, ink }: { readonly platform: "ios" | "android"; readonly ink: string }) {
  if (platform === "android") {
    return (
      <g fill={ink}>
        <text x={26} y={26} fontSize={14} fontWeight={500}>
          9:41
        </text>
        <circle cx={WIDTH / 2} cy={20} r={10} fill="#000000" />
        <rect x={WIDTH - 32} y={13} width={10} height={14} rx={2} />
      </g>
    );
  }
  return (
    <g fill={ink}>
      <text x={38} y={36} fontSize={16} fontWeight={600}>
        9:41
      </text>
      <rect x={(WIDTH - 122) / 2} y={11} width={122} height={35} rx={18} fill="#000000" />
      <rect x={WIDTH - 60} y={23} width={24} height={12} rx={3.5} fillOpacity={0.9} />
    </g>
  );
}

export function CloseRow({ p, top }: { readonly p: Palette; readonly top: number }) {
  return (
    <>
      <circle cx={38} cy={top + 22} r={16} fill={p.card} stroke={p.line} />
      <X x={30} y={top + 14} size={16} color={p.soft} />
      <text x={WIDTH - 22} y={top + 27} fontSize={14} fontWeight={500} fill={p.soft} textAnchor="end">
        Restore
      </text>
    </>
  );
}

export function Title({
  p,
  y,
  centered = false,
}: {
  readonly p: Palette;
  readonly y: number;
  readonly centered?: boolean;
}) {
  const x = centered ? WIDTH / 2 : SIDE;
  const anchor = centered ? "middle" : "start";
  return (
    <>
      <text x={x} y={y} fontSize={34} fontWeight={700} fill={p.ink} textAnchor={anchor} letterSpacing={-0.8}>
        Acme Plus
      </text>
      <text x={x} y={y + 28} fontSize={16} fill={p.soft} textAnchor={anchor}>
        Build habits that last.
      </text>
    </>
  );
}

export function Ring({
  radius,
  share,
  p,
}: {
  readonly radius: number;
  readonly share: number;
  readonly p: Palette;
}) {
  const r = radius - 8.5;
  const length = 2 * Math.PI * r;
  return (
    <g fill="none" strokeWidth={17} transform={`rotate(-90 ${WIDTH / 2} 200)`}>
      <circle cx={WIDTH / 2} cy={200} r={r} stroke={p.heroInk} strokeOpacity={0.22} />
      <circle
        cx={WIDTH / 2}
        cy={200}
        r={r}
        stroke={p.heroInk}
        strokeDasharray={`${length * share} ${length}`}
      />
    </g>
  );
}

interface HeroChipProps {
  readonly p: Palette;
  readonly x: number;
  readonly y: number;
  readonly title: string;
  readonly detail: string;
}

export function HeroChip({ p, x, y, title, detail }: HeroChipProps) {
  return (
    <g>
      <rect x={x} y={y} width={150} height={46} rx={14} fill={p.chip} />
      <rect x={x + 9} y={y + 11} width={24} height={24} rx={8} fill={p.tint} />
      <Flame x={x + 14} y={y + 16} size={14} color={p.accent} />
      <text x={x + 42} y={y + 21} fontSize={13} fontWeight={600} fill={p.ink}>
        {title}
      </text>
      <text x={x + 42} y={y + 37} fontSize={11} fontWeight={500} fill={p.soft}>
        {detail}
      </text>
    </g>
  );
}

export function PlanColumn({ p, top }: { readonly p: Palette; readonly top: number }) {
  return (
    <>
      {[
        ["Yearly", "$39.99 / year · $3.33 / mo"],
        ["Monthly", "$7.99 / month"],
      ].map(([name, price], index) => {
        const y = top + index * 72;
        const isOn = index === 0;
        return (
          <g key={name}>
            <rect
              x={SIDE}
              y={y}
              width={WIDTH - 2 * SIDE}
              height={62}
              rx={16}
              fill={p.card}
              stroke={isOn ? p.accent : p.line}
              strokeWidth={isOn ? 2.5 : 1.5}
            />
            <circle
              cx={SIDE + 26}
              cy={y + 31}
              r={isOn ? 7 : 10}
              fill="none"
              stroke={isOn ? p.accent : p.line}
              strokeWidth={isOn ? 6 : 1.5}
            />
            <text x={SIDE + 48} y={y + 27} fontSize={16} fontWeight={600} fill={p.ink}>
              {name}
            </text>
            <text x={SIDE + 48} y={y + 45} fontSize={13} fill={p.soft}>
              {price}
            </text>
            {isOn && <SaveBadge p={p} x={WIDTH - SIDE - 92} y={y + 20} />}
          </g>
        );
      })}
    </>
  );
}

export function PlanRow({ p }: { readonly p: Palette }) {
  const width = (WIDTH - 2 * SIDE - 10) / 2;
  return (
    <>
      {[
        ["Monthly", "$7.99", "per month"],
        ["Yearly", "$39.99", "$3.33 / mo"],
      ].map(([name, price, detail], index) => {
        const x = SIDE + index * (width + 10);
        const isOn = index === 1;
        return (
          <g key={name}>
            <rect
              x={x}
              y={620}
              width={width}
              height={92}
              rx={16}
              fill={p.card}
              stroke={isOn ? p.accent : p.line}
              strokeWidth={isOn ? 2.5 : 1.5}
            />
            <text x={x + 14} y={646} fontSize={13} fill={p.soft}>
              {name}
            </text>
            <text x={x + 14} y={674} fontSize={20} fontWeight={700} fill={p.ink}>
              {price}
            </text>
            <text x={x + 14} y={696} fontSize={13} fill={p.soft}>
              {detail}
            </text>
            {isOn && <SaveBadge p={p} x={x + width - 88} y={610} />}
          </g>
        );
      })}
    </>
  );
}

function SaveBadge({ p, x, y }: { readonly p: Palette; readonly x: number; readonly y: number }) {
  return (
    <>
      <rect x={x} y={y} width={76} height={22} rx={11} fill={p.accent} />
      <text x={x + 38} y={y + 15} fontSize={11.5} fontWeight={700} fill={p.onAccent} textAnchor="middle">
        Save 58%
      </text>
    </>
  );
}

export function Cta({ p }: { readonly p: Palette }) {
  return (
    <>
      <rect x={SIDE} y={CTA_TOP} width={WIDTH - 2 * SIDE} height={56} rx={17} fill={p.accent} />
      <text
        x={WIDTH / 2}
        y={CTA_TOP + 34}
        fontSize={17}
        fontWeight={600}
        fill={p.onAccent}
        textAnchor="middle"
      >
        Start free trial
      </text>
      <text x={WIDTH / 2} y={CTA_TOP + 76} fontSize={12.5} fill={p.soft} textAnchor="middle">
        7 days free, then $39.99/year. Cancel anytime.
      </text>
    </>
  );
}
