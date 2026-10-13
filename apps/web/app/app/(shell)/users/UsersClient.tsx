'use client';

import {
  accountListView,
  activeFilterCount,
  checkNewPassword,
  DEFAULT_ACCOUNT_SORT,
  formatDateTimeInZone,
  hasCountPermissionToggle,
  isAdminRole,
  manageFields,
  needsRoleChangeConfirmation,
  nextSort,
  P,
  reactivateVariant,
  roleGroupChoices,
  ROLES,
  sortColumn,
  temporaryPasswordValidUntil,
  type AccessFilter,
  type AccountSort,
  ACCOUNT_SORTS,
  type Role,
} from '@pvs/shared';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { CancelButton, Dialog } from '@/components/Dialog';
import {
  ErrorSummary,
  PasswordField,
  SubmitButton,
  TextField,
  Toggle,
  useFormAction,
  YesNoField,
} from '@/components/forms';
import { newRoleLines, RoleChangeConfirmation } from '@/components/RoleChangeConfirmation';
import { RoleRadioGroup } from '@/components/RoleRadioGroup';
import { RoleTag } from '@/components/RoleTag';
import { Sheet } from '@/components/Sheet';
import { AccountHistory } from './AccountHistory';
import { Badge, Banner, EmptyPanel, Icon } from '@/components/ui';
import { scrollRegionProps, splitEmail, useOverflowsX } from '@/lib/tableLayout';
import {
  accountStatus,
  addAccount,
  currentActiveIm,
  setTemporaryPassword,
  updateAccount,
  type ActionState,
} from './actions';

export interface AccountRow {
  for_clinic_id: string;
  id: string;
  name: string;
  email: string;
  role: Role;
  is_vet: boolean | null;
  count_permission: boolean;
  status: 'active' | 'deactivated';
  must_change_password: boolean;
  temp_password_set_at: string | null;
  temp_password_expired: boolean | null;
  has_records: boolean;
}

type Open =
  | { kind: 'add' }
  | { kind: 'manage'; id: string }
  | { kind: 'temp'; id: string }
  | { kind: 'deactivate' | 'reactivate' | 'delete'; id: string }
  | null;

/** The clinic's active IM (decision 45): a deactivated IM doesn't hold the role. */
export interface ActiveIm {
  id: string;
  name: string;
}

function countCell(a: AccountRow) {
  if (a.role === 'owner' || a.role === 'inventory_manager') return P.alwaysOn;
  if (hasCountPermissionToggle(a.role)) return a.count_permission ? P.on : P.off;
  return P.dash;
}

/** LAYOUT-014 §4.11: search applies after a 300 ms pause in typing. */
const SEARCH_PAUSE_MS = 300;

function StatusBadge({ a }: { a: AccountRow }) {
  return a.status === 'active' ? (
    <Badge kind="badge-success" icon="circle-check">
      {P.active}
    </Badge>
  ) : (
    <Badge kind="badge-neutral" icon="x">
      {P.deactivated}
    </Badge>
  );
}

interface RowProps {
  tooltip: boolean;
  canManage: (a: AccountRow) => boolean;
  onManage: (a: AccountRow) => void;
}

function ManageCell({ a, canManage, onManage }: { a: AccountRow } & Omit<RowProps, 'tooltip'>) {
  return canManage(a) ? (
    <button
      type="button"
      className="btn btn-secondary"
      onClick={() => onManage(a)}
      aria-label={`${P.manage}: ${a.name}`}
    >
      {P.manage}
    </button>
  ) : (
    <span className="font-caption muted">{P.managedByOwner}</span>
  );
}

/** PVS-027: the name opens Manage (with its Account history), only where Manage is allowed;
 * otherwise it stays plain text. */
function NameText({ a, canManage, onManage }: { a: AccountRow } & Omit<RowProps, 'tooltip'>) {
  return canManage(a) ? (
    <button type="button" className="link-button" onClick={() => onManage(a)}>
      {a.name}
    </button>
  ) : (
    a.name
  );
}

/** Name and Role headers (LAYOUT-014 §4.11): a button in the th; only the sorted one has aria-sort. */
function SortHeader({
  column,
  label,
  sort,
  onSort,
}: {
  column: 'name' | 'role';
  label: string;
  sort: AccountSort;
  onSort?: (s: AccountSort) => void;
}) {
  if (!onSort) return <th scope="col">{label}</th>;
  const s = sortColumn(sort);
  const sorted = s.column === column;
  return (
    <th
      scope="col"
      className="sortable"
      aria-sort={sorted ? (s.dir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button type="button" className="sort" onClick={() => onSort(nextSort(sort, column))}>
        <span className="sort-label">{label}</span>
        <Icon
          name={sorted ? (s.dir === 'asc' ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down'}
          size={16}
        />
      </button>
    </th>
  );
}

/** LAYOUT-020 item 2: the email breaks only after the @ (a `<wbr>` between two nowrap parts). */
function LoginEmail({ email }: { email: string }) {
  const parts = splitEmail(email);
  if (!parts) return email;
  return (
    <>
      <span className="login-email-part">{parts[0]}</span>
      <wbr />
      <span className="login-email-part">{parts[1]}</span>
    </>
  );
}

/** Desktop table (G4.3). No Veterinarian column, for any viewer (LAYOUT-014 §4.12). */
function AccountsTable({
  rows,
  caption,
  sort,
  onSort,
  empty,
  ...rp
}: RowProps & {
  rows: AccountRow[];
  caption: string;
  sort: AccountSort;
  onSort?: (s: AccountSort) => void;
  empty?: ReactNode;
}) {
  // LAYOUT-020 item 2: while the table is wider than its container, the container is a
  // focusable region named by the caption.
  const captionId = useId();
  const [scrollRef, overflows] = useOverflowsX<HTMLDivElement>();
  return (
    <div
      ref={scrollRef}
      className="table-container responsive users-scroll"
      {...scrollRegionProps(overflows, captionId)}
    >
      <table className="data users">
        <caption id={captionId} className="visually-hidden">
          {caption}
        </caption>
        <thead>
          <tr>
            <SortHeader column="name" label={P.col.name} sort={sort} onSort={onSort} />
            <th scope="col">{P.col.loginEmail}</th>
            <SortHeader column="role" label={P.col.role} sort={sort} onSort={onSort} />
            <th scope="col">{P.col.countPermission}</th>
            <th scope="col">{P.col.status}</th>
            <th scope="col">{P.col.actions}</th>
          </tr>
        </thead>
        <tbody>
          {empty ? (
            <tr className="empty-row">
              <td colSpan={6}>{empty}</td>
            </tr>
          ) : (
            rows.map((a) => (
              <tr key={a.id}>
                <th scope="row">
                  <NameText a={a} canManage={rp.canManage} onManage={rp.onManage} />
                </th>
                <td className="login-email">
                  <LoginEmail email={a.email} />
                </td>
                <td>
                  <RoleTag role={a.role} tooltip={rp.tooltip} />
                </td>
                <td>{countCell(a)}</td>
                <td>
                  <StatusBadge a={a} />
                </td>
                <td>
                  <ManageCell a={a} canManage={rp.canManage} onManage={rp.onManage} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Compact cards (LAYOUT-014 §2 phone order). No Veterinarian line. The card isn't a target. */
function AccountCards({
  rows,
  empty,
  ...rp
}: RowProps & { rows: AccountRow[]; empty?: ReactNode }) {
  if (empty)
    return (
      <div className="card-list">
        <div className="card">{empty}</div>
      </div>
    );
  return (
    <ul className="card-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {rows.map((a) => (
        <li key={a.id} className="card account-card">
          <p className="account-card-name">
            <NameText a={a} canManage={rp.canManage} onManage={rp.onManage} />
          </p>
          <dl className="account-card-list">
            <dt>{P.col.loginEmail}</dt>
            <dd>{a.email}</dd>
            <dt>{P.col.role}</dt>
            <dd>
              <RoleTag role={a.role} tooltip={rp.tooltip} />
            </dd>
            <dt>{P.col.countPermission}</dt>
            <dd>{countCell(a)}</dd>
            <dt>{P.col.status}</dt>
            <dd>
              <StatusBadge a={a} />
            </dd>
          </dl>
          <div>
            <ManageCell a={a} canManage={rp.canManage} onManage={rp.onManage} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** "Filtered to zero" panel (LAYOUT-014 §4.11 "No results"), inside the table body or a card. */
function NoResults({ line, onClear }: { line: string; onClear: () => void }) {
  return (
    <div className="no-results">
      <Icon name="search" size={28} />
      <p className="no-results-line">{line}</p>
      <button type="button" className="btn btn-tertiary" onClick={onClear}>
        {P.clearSearchAndFilters}
      </button>
    </div>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="field filter-select">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const roleFilterOptions = [
  { value: '', label: P.allRoles },
  ...ROLES.map((r) => ({ value: r, label: P.roleFilterOption[r] })),
];
const accessFilterOptions = [
  { value: '', label: P.accessOption.all },
  { value: 'with', label: P.accessOption.with },
  { value: 'without', label: P.accessOption.without },
];

/** The compact "Filters and sort" sheet body: drafts until Apply (LAYOUT-014 §4.11, G4.4). */
function FiltersSheetBody({
  sort,
  role,
  access,
  onApply,
}: {
  sort: AccountSort;
  role: Role | null;
  access: AccessFilter | null;
  onApply: (v: { sort: AccountSort; role: Role | null; access: AccessFilter | null }) => void;
}) {
  const [dSort, setDSort] = useState(sort);
  const [dRole, setDRole] = useState(role);
  const [dAccess, setDAccess] = useState(access);
  const name = useId();
  return (
    <div className="form-stack sheet-body">
      <fieldset className="field">
        <legend>{P.sortBy}</legend>
        <div className="radio-stack">
          {ACCOUNT_SORTS.map((s) => (
            <label key={s} className="radio">
              <input
                type="radio"
                name={name}
                value={s}
                checked={dSort === s}
                onChange={() => setDSort(s)}
              />
              {P.sortOption[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <FilterSelect
        id="sheet-role"
        label={P.role}
        value={dRole ?? ''}
        onChange={(v) => setDRole((v || null) as Role | null)}
        options={roleFilterOptions}
      />
      <FilterSelect
        id="sheet-access"
        label={P.controlledDrugAccess}
        value={dAccess ?? ''}
        onChange={(v) => setDAccess((v || null) as AccessFilter | null)}
        options={accessFilterOptions}
      />
      <div className="sheet-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onApply({ sort: dSort, role: dRole, access: dAccess })}
        >
          {P.apply}
        </button>
        <button
          type="button"
          className="btn btn-tertiary"
          onClick={() => {
            setDRole(null);
            setDAccess(null);
          }}
        >
          {P.clearFilters}
        </button>
      </div>
    </div>
  );
}

export function UsersClient({
  accounts,
  viewerRole,
  viewerName,
  viewerId,
  clinicName,
  timeZone,
  children,
}: {
  accounts: AccountRow[];
  viewerRole: Role;
  viewerName: string;
  viewerId: string;
  clinicName: string;
  timeZone: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<Open>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const isOwner = viewerRole === 'owner';
  // Search, filters, sort and the tooltip are for the Owner and IM only (LAYOUT-014 §4.5,
  // §4.11). The page already refuses everyone else (NotAvailable); this keeps the component honest.
  const admin = isAdminRole(viewerRole);
  const pageIm = accounts.find((a) => a.role === 'inventory_manager' && a.status === 'active');
  // LAYOUT-017 §4.8: Add, Manage and Reactivate read the current active IM when they open (and
  // again when the page data changes after a save or a refusal), not only with the page.
  const [freshIm, setFreshIm] = useState<{ key: string; im: ActiveIm | null } | null>(null);
  const openKey = open ? `${open.kind}:${'id' in open ? open.id : ''}` : '';
  useEffect(() => {
    if (!open || !['add', 'manage', 'reactivate'].includes(open.kind)) return;
    let live = true;
    void currentActiveIm().then((im) => {
      if (live) setFreshIm({ key: openKey, im });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, accounts]);
  const im: ActiveIm | null =
    freshIm && freshIm.key === openKey
      ? freshIm.im
      : pageIm
        ? { id: pageIm.id, name: pageIm.name }
        : null;
  const byId = (id: string) => accounts.find((a) => a.id === id);
  const canManage = (a: AccountRow) =>
    isOwner || (a.role !== 'owner' && a.role !== 'inventory_manager');
  const onlyOwner = accounts.length === 1 && accounts[0]!.role === 'owner';
  const done = (msg: string) => {
    setOpen(null);
    setSuccess(msg);
  };
  useEffect(() => {
    if (success) bannerRef.current?.querySelector<HTMLElement>('[role=status]')?.focus();
  }, [success]);

  // List state. All of it resets when leaving the screen (A9): it lives in this component.
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [role, setRole] = useState<Role | null>(null);
  const [access, setAccess] = useState<AccessFilter | null>(null);
  const [sort, setSort] = useState<AccountSort>(DEFAULT_ACCOUNT_SORT);
  const [lastChange, setLastChange] = useState<'filter' | 'sort' | null>(null);
  const [deactOpen, setDeactOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetKey, setSheetKey] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const accessPillRef = useRef<HTMLButtonElement>(null);
  const clearAllRef = useRef<HTMLButtonElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const deactId = useId();

  useEffect(() => {
    if (query === appliedQuery) return;
    const t = window.setTimeout(() => {
      setAppliedQuery(query);
      setLastChange('filter');
    }, SEARCH_PAUSE_MS);
    return () => window.clearTimeout(t);
  }, [query, appliedQuery]);

  const filters = { query: admin ? appliedQuery : '', role, access };
  const view = accountListView(accounts, filters, sort);
  const { activeTotal: n, deactivatedTotal: dn } = view;
  const m = view.active.length;
  const dm = view.deactivated.length;

  const clearSearch = () => {
    setQuery('');
    setAppliedQuery('');
    setLastChange('filter');
  };
  const clearAll = () => {
    setQuery('');
    setAppliedQuery('');
    setRole(null);
    setAccess(null);
    setLastChange('filter');
    searchRef.current?.focus();
  };
  const changeSort = (s: AccountSort) => {
    setSort(s);
    setLastChange('sort');
  };
  const removeRole = () => {
    flushSync(() => {
      setRole(null);
      setLastChange('filter');
    });
    (accessPillRef.current ?? searchRef.current)?.focus();
  };
  const removeAccess = () => {
    flushSync(() => {
      setAccess(null);
      setLastChange('filter');
    });
    // The last pill: Clear all goes with the pill row, so focus goes to search, as Clear all does.
    (clearAllRef.current?.isConnected ? clearAllRef.current : searchRef.current)?.focus();
  };

  const rowProps: RowProps = {
    tooltip: admin,
    canManage,
    onManage: (a) => setOpen({ kind: 'manage', id: a.id }),
  };
  const filterCount = activeFilterCount(filters);
  const showControls = admin && !onlyOwner;

  const noActive = view.narrowed && m === 0;
  const noActiveLine = dm > 0 ? P.noActiveMatchButDeactivated(dm) : P.noActiveMatch;
  const noResults = noActive ? <NoResults line={noActiveLine} onClear={clearAll} /> : undefined;

  const target = open && 'id' in open ? byId(open.id) : undefined;

  return (
    <>
      <div className="page-head">
        <h1 tabIndex={-1}>{P.usersTitle}</h1>
        <button type="button" className="btn btn-primary" onClick={() => setOpen({ kind: 'add' })}>
          <Icon name="user-plus" />
          {P.addAccount}
        </button>
      </div>
      <div ref={bannerRef}>{success ? <Banner kind="success" title={success} focus /> : null}</div>
      <div className="users-list">
        {showControls ? (
          <>
            <div className="filter-bar users-filter-bar">
              <div className="field search-field">
                <label htmlFor="users-search">{P.searchByName}</label>
                <div className="search-wrap">
                  <Icon name="search" />
                  <input
                    ref={searchRef}
                    id="users-search"
                    type="search"
                    className="input"
                    placeholder={P.searchPlaceholder}
                    autoComplete="off"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && query) {
                        e.preventDefault();
                        clearSearch();
                      }
                    }}
                  />
                  {query ? (
                    <button
                      type="button"
                      className="icon-button search-clear"
                      aria-label={P.clearSearch}
                      onClick={() => {
                        clearSearch();
                        searchRef.current?.focus();
                      }}
                    >
                      <Icon name="x" />
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="users-filter-desktop">
                <FilterSelect
                  id="users-role"
                  label={P.role}
                  value={role ?? ''}
                  onChange={(v) => {
                    setRole((v || null) as Role | null);
                    setLastChange('filter');
                  }}
                  options={roleFilterOptions}
                />
                <FilterSelect
                  id="users-access"
                  label={P.controlledDrugAccess}
                  value={access ?? ''}
                  onChange={(v) => {
                    setAccess((v || null) as AccessFilter | null);
                    setLastChange('filter');
                  }}
                  options={accessFilterOptions}
                />
              </div>
              <div className="users-filter-compact">
                <button
                  ref={filtersButtonRef}
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setSheetKey((k) => k + 1);
                    setSheetOpen(true);
                  }}
                >
                  <Icon name="funnel" />
                  {P.filtersAndSort}
                  {filterCount > 0 ? ` (${filterCount})` : ''}
                </button>
              </div>
            </div>
            {role || access ? (
              <div className="filter-pills">
                {role ? (
                  <button
                    type="button"
                    className="btn btn-secondary filter-pill"
                    aria-label={P.removeRolePill(role)}
                    onClick={removeRole}
                  >
                    {P.rolePill(role)}
                    <Icon name="x" size={16} />
                  </button>
                ) : null}
                {access ? (
                  <button
                    ref={accessPillRef}
                    type="button"
                    className="btn btn-secondary filter-pill"
                    aria-label={P.removeAccessPill(access === 'with')}
                    onClick={removeAccess}
                  >
                    {P.accessPill(access === 'with')}
                    <Icon name="x" size={16} />
                  </button>
                ) : null}
                <button
                  ref={clearAllRef}
                  type="button"
                  className="btn btn-tertiary"
                  onClick={clearAll}
                >
                  {P.clearAll}
                </button>
              </div>
            ) : null}
          </>
        ) : null}
        <p role="status" className="font-small muted users-count">
          {view.narrowed ? P.activeAccountsOf(m, n) : P.activeAccounts(n)}
          {view.narrowed && dn > 0 && lastChange ? (
            <span className="visually-hidden">. {P.deactivatedMatch(dm, dn)}</span>
          ) : null}
          {lastChange === 'sort' ? (
            <span className="visually-hidden">. {P.sortedBy[sort]}</span>
          ) : null}
        </p>
        <AccountsTable
          rows={view.active}
          caption={P.activeCaption}
          sort={sort}
          onSort={admin ? changeSort : undefined}
          empty={noResults}
          {...rowProps}
        />
        <AccountCards rows={view.active} empty={noResults} {...rowProps} />
      </div>
      {dn > 0 ? (
        <section className="deactivated-section">
          <h2>
            <button
              type="button"
              className="disclosure"
              aria-expanded={deactOpen}
              aria-controls={deactId}
              onClick={() => setDeactOpen((o) => !o)}
            >
              <Icon name={deactOpen ? 'chevron-down' : 'chevron-right'} />
              <span className="font-h4">
                {view.narrowed ? P.deactivatedSectionOf(dm, dn) : P.deactivatedSection(dn)}
              </span>
            </button>
          </h2>
          <div id={deactId} className="deactivated-content" hidden={!deactOpen}>
            {dm === 0 ? (
              <p className="font-small muted">{P.noDeactivatedMatch}</p>
            ) : (
              <>
                <AccountsTable
                  rows={view.deactivated}
                  caption={P.deactivatedCaption}
                  sort={sort}
                  onSort={admin ? changeSort : undefined}
                  {...rowProps}
                />
                <AccountCards rows={view.deactivated} {...rowProps} />
              </>
            )}
          </div>
        </section>
      ) : null}
      {onlyOwner ? (
        <EmptyPanel
          image="/brand/empty-state-users.svg"
          title={P.noOtherAccountsTitle}
          line={P.noOtherAccountsLine}
        >
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setOpen({ kind: 'add' })}
          >
            {P.addAccount}
          </button>
        </EmptyPanel>
      ) : null}
      {children}

      {showControls ? (
        <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={P.filtersAndSort}>
          <FiltersSheetBody
            key={sheetKey}
            sort={sort}
            role={role}
            access={access}
            onApply={(v) => {
              setSort(v.sort);
              setRole(v.role);
              setAccess(v.access);
              setLastChange(v.sort !== sort ? 'sort' : 'filter');
              setSheetOpen(false);
            }}
          />
        </Sheet>
      ) : null}

      <Dialog open={open?.kind === 'add'} onClose={() => setOpen(null)} title={P.addAccount}>
        {open?.kind === 'add' ? (
          <AddAccountForm
            viewerRole={viewerRole}
            clinicName={clinicName}
            im={im}
            onDone={done}
            onCancel={() => setOpen(null)}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={open?.kind === 'manage'}
        onClose={() => setOpen(null)}
        title={target?.name ?? ''}
      >
        {open?.kind === 'manage' && target ? (
          <ManageForm
            a={target}
            viewerRole={viewerRole}
            viewerId={viewerId}
            im={im}
            clinicName={clinicName}
            timeZone={timeZone}
            onDone={done}
            onCancel={() => setOpen(null)}
            onOpen={(kind) => setOpen({ kind, id: target.id })}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={open?.kind === 'temp'}
        onClose={() => setOpen({ kind: 'manage', id: target!.id })}
        title={target ? P.setTempTitle(target.name) : ''}
      >
        {open?.kind === 'temp' && target ? (
          <TempPasswordForm
            a={target}
            viewerName={viewerName}
            onDone={done}
            onCancel={() => setOpen({ kind: 'manage', id: target.id })}
          />
        ) : null}
      </Dialog>
      {(['deactivate', 'reactivate', 'delete'] as const).map((k) => (
        <Dialog
          key={k}
          open={open?.kind === k}
          onClose={() => setOpen(target ? { kind: 'manage', id: target.id } : null)}
          // §4.6: the IM's Deactivate confirmation is an alertdialog. B1 is decided by Dialog:
          // Deactivate and Delete have no input (backdrop = Cancel); Reactivate has the role input.
          alert={k === 'deactivate' && !!im && target?.id === im.id}
          title={
            target
              ? k === 'deactivate'
                ? P.deactivateTitle(target.name)
                : k === 'reactivate'
                  ? P.reactivateTitle(target.name)
                  : P.deleteTitle(target.name)
              : ''
          }
        >
          {open?.kind === k && target ? (
            k === 'reactivate' ? (
              <ReactivateForm
                a={target}
                viewerRole={viewerRole}
                viewerName={viewerName}
                im={im}
                clinicName={clinicName}
                onDone={done}
                onCancel={() => setOpen({ kind: 'manage', id: target.id })}
              />
            ) : (
              <StatusForm
                op={k}
                a={target}
                isActiveIm={!!im && target.id === im.id && target.status === 'active'}
                clinicName={clinicName}
                onDone={done}
                onCancel={() => setOpen({ kind: 'manage', id: target.id })}
              />
            )
          ) : null}
        </Dialog>
      ))}
    </>
  );
}

/** LAYOUT-009 S5 preview line: info icon and a muted small line. */
function PreviewLine({ children }: { children: ReactNode }) {
  return (
    <p className="preview-line">
      <Icon name="info" size={18} />
      <span>{children}</span>
    </p>
  );
}

function AddAccountForm({
  viewerRole,
  clinicName,
  im,
  onDone,
  onCancel,
}: {
  viewerRole: Role;
  clinicName: string;
  im: ActiveIm | null;
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(addAccount, {});
  const [role, setRole] = useState<Role | null>(null);
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  // §4.1, §4.3: IM is an unavailable choice while the clinic has an active IM; the IM viewer
  // never sees it (check 19).
  const choices = roleGroupChoices({
    viewer: viewerRole,
    purpose: 'add',
    activeImId: im?.id ?? null,
  });
  const chosen = role && choices.some((c) => c.role === role && !c.unavailable) ? role : null;
  const isIm = chosen === 'inventory_manager';
  const errors = state.errors ?? {};
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      <ErrorSummary
        errors={errors}
        order={['name', 'email', 'role', 'is_vet', 'temporary_password']}
        labels={errors.is_vet ? { is_vet: P.chooseYesNoSummary } : undefined}
      />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <TextField name="name" label={P.name} autoComplete="off" error={errors.name} />
      <TextField
        name="email"
        label={P.loginEmail}
        type="email"
        autoComplete="off"
        error={errors.email}
      />
      <RoleRadioGroup
        name="role"
        label={P.role}
        choices={choices}
        value={chosen}
        onChange={setRole}
        imName={im?.name}
        error={errors.role}
        disabled={pending}
        fieldId="field-role"
      />
      {isIm ? (
        <YesNoField
          name="is_vet"
          legend={P.isVetQuestion}
          help={P.isVetHelp}
          error={errors.is_vet}
        />
      ) : null}
      {chosen === 'veterinarian' || chosen === 'technician_controlled' ? (
        <p className="font-small muted">{P.countStartsOff}</p>
      ) : null}
      <PasswordField
        name="temporary_password"
        label={P.temporaryPassword}
        help={P.helpTemporaryPassword}
        autoComplete="new-password"
        error={errors.temporary_password}
      />
      <p className="readonly-value">{P.clinicReadOnly(clinicName)}</p>
      <p className="font-small muted">{P.auditNoteAccount}</p>
      <div className="dialog-actions">
        <SubmitButton pending={pending}>{P.addAccount}</SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}

function ManageForm({
  a,
  viewerRole,
  viewerId,
  im,
  clinicName,
  timeZone,
  onDone,
  onCancel,
  onOpen,
}: {
  a: AccountRow;
  viewerRole: Role;
  viewerId: string;
  im: ActiveIm | null;
  clinicName: string;
  timeZone: string;
  onDone: (m: string) => void;
  onCancel: () => void;
  onOpen: (k: 'temp' | 'deactivate' | 'reactivate' | 'delete') => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(updateAccount, {});
  const isOwner = viewerRole === 'owner';
  const ownRow = a.role === 'owner';
  const fields = manageFields(viewerRole, a);
  const roleMode = fields.role;
  const [role, setRole] = useState<Role>(a.role);
  const [vet, setVet] = useState<boolean>(!!a.is_vet);
  const [count, setCount] = useState<boolean>(a.count_permission);
  const [confirm, setConfirm] = useState(false);
  const saveRef = useRef<HTMLDivElement>(null);
  const countHelpId = useId();
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);

  const imId = im?.id ?? null;
  const choices = roleGroupChoices({
    viewer: viewerRole,
    purpose: 'manage',
    activeImId: imId,
    target: { id: a.id, role: a.role, status: a.status },
  });
  const changed = role !== a.role;
  const wasActiveIm = a.role === 'inventory_manager' && a.status === 'active' && a.id === imId;
  // A deactivated account's Veterinarian is read-only text, like Role (owner, 10:47 CT).
  const showVetToggle = fields.vetToggle && !changed;
  const showCount = fields.countToggle && !changed;
  // BRIEF-023 R1–R2: offered whether or not the person chose their own password. The Owner for
  // any account but their own; the IM for SM, T-, T+ and Vet. A deactivated account shows the
  // status line only (T20); its password is set in Reactivate (R6).
  const showTemp =
    a.id !== viewerId &&
    (isOwner
      ? a.role !== 'owner'
      : ['staff_member', 'technician', 'technician_controlled', 'veterinarian'].includes(a.role));
  const tempExpired = !!a.temp_password_expired; // computed by the server clock (clinic_accounts view)
  const errors = state.errors ?? {};

  const submitMain = (e: React.FormEvent<HTMLFormElement>) => {
    // §4.4: a change away from the clinic's active IM goes through the confirmation first.
    if (!confirm && needsRoleChangeConfirmation(a, role, imId)) {
      e.preventDefault();
      setConfirm(true);
      return;
    }
    onSubmit(e);
  };

  return (
    <>
      <form onSubmit={submitMain} className="form-stack" noValidate>
        {state.banner && !confirm ? <Banner kind="error" title={state.banner} /> : null}
        <input type="hidden" name="account_id" value={a.id} />
        <input type="hidden" name="account_name" value={a.name} />
        {/* §4.9 item 9: the role the dialog opened with; a stale one is refused. */}
        <input type="hidden" name="expected_role" value={a.role} />
        <input type="hidden" name="was_active_im" value={wasActiveIm ? 'yes' : 'no'} />
        {roleMode === 'read_only' ? (
          // A deactivated account: the recorded role as text (LAYOUT-009 G4.2 read-only); it is
          // chosen again only in Reactivate (§4.7). No role is sent, so Save never changes it.
          <>
            <div className="field">
              <span className="label">{P.role}</span>
              <span>{P.roleOption(a.role)}</span>
            </div>
            <input type="hidden" name="role" value="" />
          </>
        ) : roleMode === 'editable' ? (
          <>
            <RoleRadioGroup
              name="role"
              label={P.role}
              choices={choices}
              value={role}
              onChange={setRole}
              imName={im?.name}
              error={errors.role}
              disabled={pending}
              fieldId="field-role"
            />
            {changed && hasCountPermissionToggle(a.role) && a.count_permission ? (
              <Banner kind="info" title={P.countWillTurnOff} />
            ) : null}
            {changed && role === 'veterinarian' ? (
              <p className="font-small muted">{P.vetFixedYes}</p>
            ) : null}
            {changed && role === 'inventory_manager' ? (
              <p className="font-small muted">
                {a.role === 'veterinarian' ? P.vetStartsYes : P.vetStartsNo}
              </p>
            ) : null}
          </>
        ) : (
          <input type="hidden" name="role" value="" />
        )}
        <div className="field">
          <span className="label">{P.veterinarian}</span>
          {showVetToggle ? (
            <div>
              <Toggle
                label={`${P.veterinarian}: ${a.name}`}
                checked={vet}
                onChange={setVet}
                name="is_vet"
              />
            </div>
          ) : a.role === 'veterinarian' || (changed && role === 'veterinarian') ? (
            <span>{P.yes}</span>
          ) : a.role === 'owner' || a.role === 'inventory_manager' ? (
            <span>{a.is_vet ? P.yes : P.no}</span>
          ) : (
            <span>{P.dash}</span>
          )}
        </div>
        {!showVetToggle ? <input type="hidden" name="is_vet" value="" /> : null}
        {showCount ? (
          <div className="field">
            <span className="label">{P.countPermission}</span>
            <div>
              <Toggle
                label={`${P.countPermission}: ${a.name}`}
                checked={count}
                onChange={setCount}
                name="count_permission"
                describedBy={countHelpId}
              />
            </div>
            <p className="help" id={countHelpId}>
              {P.countPermissionHelp}
            </p>
          </div>
        ) : (
          <input type="hidden" name="count_permission" value="" />
        )}
        {showTemp ? (
          <div className="field">
            <span className="label">{P.temporaryPasswordSection}</span>
            <p className="font-small muted">
              {a.status !== 'active'
                ? P.tempStatusDeactivated
                : a.must_change_password && a.temp_password_set_at
                  ? tempExpired
                    ? P.tempStatusExpired(formatDateTimeInZone(a.temp_password_set_at, timeZone))
                    : P.tempStatusValid(
                        formatDateTimeInZone(a.temp_password_set_at, timeZone),
                        formatDateTimeInZone(
                          temporaryPasswordValidUntil(a.temp_password_set_at).toISOString(),
                          timeZone,
                        ),
                      )
                  : P.tempStatusOwn}
            </p>
            {a.status === 'active' ? (
              <div>
                <button
                  type="button"
                  className="btn btn-secondary temp-password-btn"
                  onClick={() => onOpen('temp')}
                >
                  <Icon name="key-round" />
                  {P.setNewTemporaryPassword}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
        {!ownRow ? (
          <>
            <hr className="divider" />
            <div className="field">
              <span className="label">{P.accountStatus}</span>
              <div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onOpen(a.status === 'active' ? 'deactivate' : 'reactivate')}
                >
                  {a.status === 'active' ? P.deactivate : P.reactivate}
                </button>
              </div>
              {!a.has_records ? (
                <div>
                  <button
                    type="button"
                    className="btn btn-destructive"
                    onClick={() => onOpen('delete')}
                  >
                    {P.deleteAccount}
                  </button>
                </div>
              ) : (
                <p className="font-small muted">{P.hasRecords}</p>
              )}
            </div>
          </>
        ) : null}
        <RoleChangeConfirmation
          open={confirm}
          name={a.name}
          newRole={changed ? role : null}
          clinicName={clinicName}
          banner={confirm ? state.banner : undefined}
          pending={pending}
          onCancel={() => {
            setConfirm(false);
            // Back to Manage with the new role still checked; focus to Save changes (§4.4).
            window.setTimeout(
              () => saveRef.current?.querySelector<HTMLElement>('button[type=submit]')?.focus(),
              0,
            );
          }}
        />
        <p className="font-small muted">{P.auditNoteAccount}</p>
        <div className="dialog-actions" ref={saveRef}>
          {/* Nothing editable (a deactivated account): no Save, only Cancel and close, as in the
            LAYOUT-009 S2 switcher. */}
          {fields.canSave ? <SubmitButton pending={pending}>{P.saveChanges}</SubmitButton> : null}
          <CancelButton onClick={onCancel} />
        </div>
      </form>
      {/* LAYOUT-027b: read-only, so outside the form; collapsed on every open of Manage. */}
      <AccountHistory initial={null} timeZone={timeZone} account={a.id} />
    </>
  );
}

/**
 * §4.7: Reactivate any account. The role is chosen again: a required group with nothing checked,
 * "Was: [role]" as help, the variant's intro, the chosen role's lines, and a primary that stays
 * aria-disabled (focusable, pressable) until a role is checked. The backdrop does nothing (B1).
 */
function ReactivateForm({
  a,
  viewerRole,
  viewerName,
  im,
  clinicName,
  onDone,
  onCancel,
}: {
  a: AccountRow;
  viewerRole: Role;
  viewerName: string;
  im: ActiveIm | null;
  clinicName: string;
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(accountStatus, {});
  const [role, setRole] = useState<Role | null>(null);
  // BRIEF-023 R6: the temporary password is required with the role.
  const [pwProblem, setPwProblem] = useState<ReturnType<typeof checkNewPassword>>(null);
  const [missing, setMissing] = useState(0);
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  // §4.8: after an IM refusal the group reloads with nothing checked.
  const [seenStamp, setSeenStamp] = useState(state.stamp);
  if (seenStamp !== state.stamp) {
    setSeenStamp(state.stamp);
    if (state.reload) setRole(null);
  }
  const choices = roleGroupChoices({
    viewer: viewerRole,
    purpose: 'reactivate',
    activeImId: im?.id ?? null,
    target: { id: a.id, role: a.role, status: a.status },
  });
  const chosen = role && choices.some((c) => c.role === role && !c.unavailable) ? role : null;
  const variant = reactivateVariant(a, im?.id ?? null);
  const intro =
    variant === 'i'
      ? P.reactivateIntro.i(a.name, clinicName, im?.name ?? '')
      : variant === 'ii'
        ? P.reactivateIntro.ii(a.name, clinicName)
        : P.reactivateIntro.iii(a.name);
  const groupError =
    (missing > 0 && !chosen) || state.errors?.role ? P.chooseRoleFor(a.name) : undefined;
  const pwError = pwProblem ? P[pwProblem] : state.errors?.temporary_password;
  const summaryErrors: Record<string, string> = {};
  if (groupError) summaryErrors.role = groupError;
  if (pwError) summaryErrors.temporary_password = pwError;
  const lines: string[] =
    chosen === 'inventory_manager'
      ? [
          a.role === 'inventory_manager'
            ? P.vetAsRecorded(!!a.is_vet)
            : a.role === 'veterinarian'
              ? P.vetStartsYes
              : P.vetStartsNo,
          P.becomeIm(clinicName),
        ]
      : chosen
        ? newRoleLines(chosen)
        : [];

  return (
    <form
      onSubmit={(e) => {
        // G4.2: one press shows every problem (role, then password); nothing is sent.
        const typed = new FormData(e.currentTarget).get('temporary_password');
        const problem = checkNewPassword(typeof typed === 'string' ? typed : '');
        setPwProblem(problem);
        if (!chosen || problem) {
          e.preventDefault();
          if (!pending) setMissing((n) => n + 1);
          return;
        }
        onSubmit(e);
      }}
      className="form-stack"
      noValidate
    >
      <ErrorSummary
        errors={summaryErrors}
        labels={{ role: P.chooseRoleToReactivate(a.name), temporary_password: P.temporaryPassword }}
        order={['role', 'temporary_password']}
        focusKey={missing + (state.stamp ?? 0)}
      />
      {state.banner ? <Banner kind="error" title={state.banner} focus /> : null}
      <input type="hidden" name="op" value="reactivate" />
      <input type="hidden" name="account_id" value={a.id} />
      <input type="hidden" name="account_name" value={a.name} />
      <p>{intro}</p>
      <RoleRadioGroup
        name="role"
        label={P.roleAfterReactivating}
        help={P.wasRole(a.role)}
        choices={choices}
        value={chosen}
        onChange={setRole}
        imName={im?.name}
        error={groupError}
        disabled={pending}
        fieldId="field-role"
      />
      {lines.map((l) => (
        <PreviewLine key={l}>{l}</PreviewLine>
      ))}
      {/* LAYOUT-023-024: role lines, then T13, the password field and the audit line. */}
      <p>{P.reactivateLine}</p>
      <PasswordField
        name="temporary_password"
        label={P.temporaryPassword}
        help={P.helpNewTemporaryPassword}
        autoComplete="new-password"
        error={pwError}
      />
      <p className="font-small muted">{P.reactivateAudit(viewerName, a.name)}</p>
      <div className="dialog-actions stack-actions">
        <button
          type="submit"
          className="btn btn-primary"
          aria-disabled={!chosen || pending ? true : undefined}
          aria-busy={pending || undefined}
          disabled={pending}
        >
          {pending ? P.saving : chosen ? P.reactivateAs(chosen) : P.reactivate}
        </button>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}

function TempPasswordForm({
  a,
  viewerName,
  onDone,
  onCancel,
}: {
  a: AccountRow;
  viewerName: string;
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(setTemporaryPassword, {});
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  const errors = state.errors ?? {};
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      <ErrorSummary errors={errors} order={['temporary_password']} />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      {/* T7 while on a temporary password; T8 once they chose their own. */}
      <p>{a.must_change_password ? P.setTempLine : P.setTempLineOwn}</p>
      <input type="hidden" name="account_id" value={a.id} />
      <input type="hidden" name="account_name" value={a.name} />
      <PasswordField
        name="temporary_password"
        label={P.newTemporaryPassword}
        help={P.helpNewTemporaryPassword}
        autoComplete="new-password"
        error={errors.temporary_password}
      />
      <p className="font-small muted">{P.setTempAudit(viewerName, a.name)}</p>
      <div className="dialog-actions">
        <SubmitButton pending={pending}>{P.setTempButton}</SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}

function StatusForm({
  op,
  a,
  isActiveIm,
  clinicName,
  onDone,
  onCancel,
}: {
  op: 'deactivate' | 'delete';
  a: AccountRow;
  isActiveIm: boolean;
  clinicName: string;
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(accountStatus, {});
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  const vetOrTplus = hasCountPermissionToggle(a.role);
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="account_id" value={a.id} />
      <input type="hidden" name="account_name" value={a.name} />
      <input type="hidden" name="was_active_im" value={isActiveIm ? 'yes' : 'no'} />
      {op === 'deactivate' ? (
        <>
          <p>{P.deactivateLine}</p>
          {/* §4.6: the IM's three lines (ruling a, decision 49). */}
          {isActiveIm ? (
            <div>
              <p className="label">{P.whatHappens}</p>
              <ul className="what-happens">
                <li>{P.noImUntilAssigned(clinicName)}</li>
                <li>{P.youHaveImDuties}</li>
                <li>{P.imRoleAvailableNow}</li>
              </ul>
            </div>
          ) : null}
          {vetOrTplus ? <p className="font-small">{P.countTurnsOff}</p> : null}
        </>
      ) : (
        <p>{P.deleteLine}</p>
      )}
      <p className="font-small muted">{P.auditNoteAccount}</p>
      <div className={`dialog-actions${isActiveIm ? ' stack-actions' : ''}`}>
        <SubmitButton pending={pending} kind={op === 'delete' ? 'destructive' : 'primary'}>
          {op === 'deactivate' ? P.deactivate : P.deleteAccount}
        </SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}
