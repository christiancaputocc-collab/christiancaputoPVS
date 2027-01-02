import {
  ICONS,
  P,
  type IconName,
  type InventoryRow,
  type ProductGroup,
  type Schedule,
} from '@pvs/shared';
import type { ReactNode } from 'react';

export function Icon({
  name,
  size = 20,
  label,
}: {
  name: IconName;
  size?: number;
  label?: string;
}) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      focusable="false"
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}

export function Badge({
  kind,
  icon,
  children,
}: {
  kind: string;
  icon?: IconName;
  children: ReactNode;
}) {
  return (
    <span className={`badge ${kind}`}>
      {icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </span>
  );
}

export function ProductGroupBadge({ group }: { group: ProductGroup }) {
  return group === 'controlled_drug' ? (
    <Badge kind="badge-controlled" icon="lock">
      {P.productGroups[group]}
    </Badge>
  ) : (
    <Badge kind="badge-neutral">{P.productGroups[group]}</Badge>
  );
}

export function ScheduleBadge({ schedule }: { schedule: Schedule }) {
  return <Badge kind="badge-controlled">{P.schedule(schedule)}</Badge>;
}

/** G4.8 tags. Never interactive or focusable; the server decides them. */
export function ExpiryTag({ tag }: { tag: InventoryRow['expiry_tag'] }) {
  if (tag === 'expired')
    return (
      <Badge kind="tag-error" icon="octagon-alert">
        {P.tags.expired}
      </Badge>
    );
  if (tag === 'expiring')
    return (
      <Badge kind="tag-warning" icon="triangle-alert">
        {P.tags.expiring}
      </Badge>
    );
  return null;
}

export function BelowReorderTag() {
  return (
    <Badge kind="tag-warning" icon="triangle-alert">
      {P.tags.below}
    </Badge>
  );
}

export function Banner({
  kind,
  title,
  children,
  id,
  focus,
  live = true,
}: {
  kind: 'success' | 'error' | 'info' | 'warning';
  title: ReactNode;
  children?: ReactNode;
  id?: string;
  focus?: boolean;
  live?: boolean;
}) {
  const icon: IconName =
    kind === 'success'
      ? 'circle-check'
      : kind === 'error'
        ? 'octagon-alert'
        : kind === 'warning'
          ? 'triangle-alert'
          : 'info';
  return (
    <div
      id={id}
      className={`banner banner-${kind}`}
      role={kind === 'error' ? 'alert' : live ? 'status' : undefined}
      tabIndex={focus ? -1 : undefined}
    >
      <Icon name={icon} />
      <div>
        <p className="banner-title">{title}</p>
        {children ? <div className="font-small">{children}</div> : null}
      </div>
    </div>
  );
}

export function EmptyPanel({
  image,
  title,
  line,
  children,
}: {
  image: string;
  title: string;
  line: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-panel">
      {/* Decorative first-use illustration (G5.6) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" aria-hidden="true" />
      <p className="empty-title">{title}</p>
      <p className="font-small muted">{line}</p>
      {children}
    </div>
  );
}

export function ZeroState({
  icon,
  text,
  children,
}: {
  icon: IconName;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="zero-state">
      <Icon name={icon} />
      <span>{text}</span>
      {children}
    </div>
  );
}

/** Decorative paw accent (BRAND example art proposals/work/brand-rev3/paw-accent.svg), one per view. */
export function PawAccent() {
  return (
    <svg className="paw" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g fill="currentColor">
        <ellipse cx="4.7" cy="10.4" rx="2.1" ry="2.7" transform="rotate(-22 4.7 10.4)" />
        <ellipse cx="9.1" cy="5.7" rx="2.3" ry="3.0" transform="rotate(-8 9.1 5.7)" />
        <ellipse cx="14.9" cy="5.7" rx="2.3" ry="3.0" transform="rotate(8 14.9 5.7)" />
        <ellipse cx="19.3" cy="10.4" rx="2.1" ry="2.7" transform="rotate(22 19.3 10.4)" />
        <path d="M12 11.4c3.2 0 6.3 3.3 6.3 6.5 0 2.1-1.5 3.3-3.3 3.3-1.3 0-2-.6-3-.6s-1.7.6-3 .6c-1.8 0-3.3-1.2-3.3-3.3 0-3.2 3.1-6.5 6.3-6.5z" />
      </g>
    </svg>
  );
}

export function Logo({ file, className }: { file: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/brand/${file}`} alt={P.logoAlt} className={className} />;
}
