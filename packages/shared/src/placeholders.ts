/**
 * Every on-screen label in this slice, exactly as LAYOUT-009 (rev 3) writes it. These are
 * PLACEHOLDERS, not copy: the copy owner replaces them. "[placeholder]" and "[ph]" are kept as the
 * spec shows them. Labels the spec gives without a marker (column headings, field labels, button
 * labels named in the spec text) are marked "[placeholder]" here so nothing reads as final copy.
 * Nothing here is new wording: where the spec names a state without wording, the label says so
 * (for example the F30 message, which waits on this build's answer).
 */
import { ROLE_LABELS, type Role } from './roles';

/**
 * LAYOUT-016 §4.3: the range a history count or empty state names. Its wording only ever
 * appears inside the marked strings below ("Account history (12 in the last 90 days)
 * [placeholder]"), never on its own.
 */
export type HistoryScope =
  | { kind: 'last_days'; days: number }
  | { kind: 'this_year' }
  | { kind: 'custom'; from: string; to: string };

function scopeText(scope: HistoryScope | string): string {
  if (typeof scope === 'string') return scope;
  if (scope.kind === 'last_days') return `in the last ${scope.days} days`;
  if (scope.kind === 'this_year') return 'this year';
  return `from ${scope.from} to ${scope.to}`;
}
const ph = (s: string) => `${s} [placeholder]`;
/** LAYOUT-014 §4.11 full role names for the Role filter and its pill (used only with a marker). */
const ROLE_FULL: Record<Role, string> = {
  owner: 'Owner',
  inventory_manager: 'Inventory manager',
  veterinarian: 'Veterinarian',
  technician_controlled: 'Technician, with controlled drug permissions',
  technician: 'Technician, without controlled drug permissions',
  staff_member: 'Staff member',
};

export const P = {
  // Brand and shell (G1)
  logoAlt: '[placeholder] Pyrenees Veterinary Solutions',
  clinic: 'Clinic [placeholder]',
  switchClinic: 'Switch clinic [placeholder]',
  switchShort: 'Switch [placeholder]',
  signOut: 'Sign out [placeholder]',
  account: 'Account [placeholder]',
  menu: 'Menu [placeholder]',
  mainNav: '[placeholder] Main',
  skipToContent: 'Skip to content [placeholder]',
  nav: {
    inventory: ph('Inventory'),
    users: ph('Users and roles'),
    settings: ph('Clinic settings'),
    clinics: ph('Clinics'),
  },
  close: '[placeholder: close]',
  cancel: ph('Cancel'),
  saving: 'Saving… [placeholder]',
  loading: '[placeholder: loading]',
  stillLoading: '[placeholder] Still loading',
  tryAgain: 'Try again [placeholder]',
  showMore: 'Show more [placeholder]',
  loadFailed: '[placeholder: load failed]',
  noConnection: '[placeholder] No connection',
  signedOut: '[placeholder] Signed out',
  notAvailableTitle: '[placeholder] Page not available',
  notAvailableLine: '[placeholder: one line]',
  goToInventory: 'Go to Inventory [placeholder]',
  desktopOnly: '[placeholder] Available on the desktop program only',
  serverRefusal: '[placeholder: neutral server refusal]',
  errorSummaryTitle: '[placeholder] There is a problem',
  dash: '—',

  // S1 Sign in, reset request, reset web page
  signInTitle: 'Sign in [placeholder]',
  signInButton: 'Sign in [placeholder]',
  signingIn: '[placeholder: busy]',
  email: ph('Email'),
  password: ph('Password'),
  show: 'Show [placeholder]',
  hide: 'Hide [placeholder]',
  showPassword: '[placeholder] Show password',
  hidePassword: '[placeholder] Hide password',
  forgotPassword: 'Forgot your password? [placeholder]',
  signInRefused: '[placeholder: generic sign-in refusal]',
  enterEmail: '[placeholder: email required]',
  enterSignInPassword: '[placeholder: password required]',
  backToSignIn: 'Back to sign in [placeholder]',
  resetTitle: '[placeholder: reset request heading]',
  resetHelp: '[placeholder: one help line]',
  sendResetLink: 'Send reset link [placeholder]',
  sending: '[placeholder: busy]',
  linkSentTitle: '[placeholder: link sent heading]',
  linkSent: '[placeholder: generic link sent message]',
  setNewPasswordTitle: 'Set a new password [placeholder]',
  forAccount: (email: string) => `[placeholder: account email] ${email}`,
  newPassword: ph('New password'),
  confirmNewPassword: ph('Confirm new password'),
  savePassword: 'Save password [placeholder]',
  passwordSavedTitle: 'Password saved [placeholder]',
  passwordSavedSignIn: '[placeholder] Sign in with it on the PVS phone app or the desktop program',
  goToSignIn: 'Go to sign in [placeholder]',
  linkNoLongerWorks: '[placeholder] This link no longer works',
  sendNewLink: 'Send a new link [placeholder]',

  // Password help and messages (G4.2b)
  helpResetPassword: '[ph] 12 to 64 characters',
  helpS1bPassword: '[ph] 12 to 64 characters. Not the same as your temporary password.',
  helpTemporaryPassword:
    '[ph] 12 to 64 characters. Valid for 7 days. Tell the person yourself; they must change it when they first sign in.',
  helpNewTemporaryPassword: '[ph] 12 to 64 characters. Tell the person yourself.',
  password_empty: '[ph] Enter a password',
  confirm_empty: '[ph] Confirm the password',
  password_too_short: '[ph] Use at least 12 characters',
  password_too_long: '[ph] Use 64 characters or fewer',
  /** F30: wording waits on the copy owner; the rule is in HANDOFF.md (over 72 UTF-8 bytes). */
  password_too_long_to_store: '[ph] Too long to store in full (F30 message)',
  confirm_mismatch: '[ph] The two passwords don’t match',
  password_same_as_temporary: '[ph] Choose a password that’s different from your temporary one',

  // S1b
  s1bTitle: 'Choose your own password [placeholder]',
  s1bIntro:
    '[placeholder] Your account was set up with a temporary password. Choose a new one to continue.',
  signedInAs: (email: string) => `[ph] Signed in as ${email}`,
  saveAndContinue: 'Save and continue [placeholder]',
  passwordSavedBanner: '[placeholder] Password saved',

  // S2
  chooseClinicTitle: 'Choose a clinic [placeholder]',
  switchClinicTitle: 'Switch clinic [placeholder]',
  switchClinicHelp: '[placeholder: one help line]',
  current: 'Current [placeholder]',
  nowViewing: (clinic: string) => `[placeholder] Now viewing ${clinic}`,

  // S3 Inventory
  inventoryTitle: 'Inventory [placeholder]',
  location: ph('Location'),
  productGroup: ph('Product group'),
  all: 'All [placeholder]',
  clearFilters: 'Clear filters [placeholder]',
  filters: 'Filters [placeholder]',
  apply: ph('Apply'),
  clear: ph('Clear'),
  removeFilter: (value: string) => `Remove filter: ${value} [placeholder]`,
  rowCount: (n: number) => `[placeholder] ${n} rows`,
  inventoryCaption: (clinic: string) => `[placeholder] Inventory for ${clinic}`,
  col: {
    item: ph('Item'),
    productGroup: ph('Product group'),
    schedule: ph('Schedule'),
    lot: ph('Lot'),
    location: ph('Location'),
    onHand: ph('On hand'),
    reorderPoint: ph('Reorder point'),
    status: ph('Status'),
    expires: ph('Expires'),
    when: ph('When'),
    who: ph('Who'),
    whatChanged: ph('What changed'),
    oldValue: ph('Old value'),
    newValue: ph('New value'),
    reason: ph('Reason'),
    change: ph('Change'),
    lotLocation: ph('Lot / location'),
    field: ph('Field'),
    name: ph('Name'),
    loginEmail: ph('Login email'),
    role: ph('Role'),
    veterinarian: ph('Veterinarian'),
    countPermission: ph('Count permission'),
    actions: ph('Actions'),
    drugName: ph('Drug name'),
    addedByOn: ph('Added by / on'),
    remove: ph('Remove'),
    addedRemoved: ph('Added and removed by / on / reason'),
    clinicName: ph('Clinic name'),
    address: ph('Address'),
    inventoryManager: ph('Inventory manager'),
    lowStock: ph('Low-stock notifications'),
    expiring: ph('Expiring notifications'),
    manageIm: ph('Manage IM'),
  },
  noItemsTitle: '[placeholder] No items yet',
  noItemsLine: '[placeholder] Items are added in a later step',
  noRowsMatch: '[placeholder] No rows match these filters',
  productGroups: {
    not_medication: 'Not a medication [placeholder]',
    non_controlled_drug: 'Non-controlled drug [placeholder]',
    controlled_drug: 'Controlled drug [placeholder]',
  },
  schedule: (s: string) => `Schedule ${s} [placeholder]`,
  tags: {
    expiring: 'Expiring [placeholder]',
    expired: 'Expired [placeholder]',
    below: 'Below reorder point [placeholder]',
  },

  // S4 Item detail
  backToInventory: 'Inventory [placeholder]',
  itemDetails: 'Item details [placeholder]',
  lots: 'Lots [placeholder]',
  countHistory: ph('Count-change history'),
  itemHistory: ph('Item change history'),
  unit: ph('Unit'),
  finishedForm: ph('Finished form'),
  unitsPerContainer: ph('Units per container'),
  warningWindow: ph('Expiration warning window'),
  windowSource: {
    clinic_default: '(clinic default) [placeholder]',
    product: '(this product) [placeholder]',
  },
  days: (n: number) => `${n} [placeholder] days`,
  noLots: '[placeholder] No lots recorded',
  noCountChanges: '[placeholder] No count changes recorded yet',
  noChanges: '[placeholder] No changes recorded yet',
  movementReasons: {
    received: ph('Received'),
    count_correction: ph('Count correction'),
    waste: ph('Waste'),
    expired: ph('Expired'),
    broken: ph('Broken'),
    dispensed: ph('Dispensed'),
  },

  // S5 Users and roles
  usersTitle: 'Users and roles [placeholder]',
  addAccount: 'Add account [placeholder]',
  manage: ph('Manage'),
  managedByOwner: '[placeholder] Managed by the Owner',
  yes: 'Yes [placeholder]',
  no: 'No [placeholder]',
  on: ph('On'),
  off: ph('Off'),
  alwaysOn: '[placeholder] Always on',
  active: ph('Active'),
  deactivated: ph('Deactivated'),
  removed: ph('Removed'),
  // S5 list, LAYOUT-014 rev 2 (role tags, search, filter, sort, Deactivated section). Copy is
  // the spec's [placeholder] text; Content owns the final words.
  roleTag: {
    /** Visually hidden remainder of the tag's accessible name (§4.9). */
    withRemainder: ', with controlled drug permissions [placeholder]',
    withoutRemainder: ', without controlled drug permissions [placeholder]',
    /** Tooltip text (§4.1, §4.5): the full role in words. */
    tooltip: (short: string, controlled: boolean) =>
      `${short}, ${controlled ? 'with' : 'without'} controlled drug permissions [ph]`,
    unknown: '[placeholder] Role unknown',
  },
  searchByName: 'Search by name [placeholder]',
  searchPlaceholder: '[placeholder] Name',
  clearSearch: 'Clear search [placeholder]',
  allRoles: 'All roles [placeholder]',
  /** Role filter options: full role names, so the two Technicians aren't ambiguous (§4.11). */
  roleFilterOption: {
    owner: ph(ROLE_FULL.owner),
    inventory_manager: ph(ROLE_FULL.inventory_manager),
    veterinarian: ph(ROLE_FULL.veterinarian),
    technician_controlled: ph(ROLE_FULL.technician_controlled),
    technician: ph(ROLE_FULL.technician),
    staff_member: ph(ROLE_FULL.staff_member),
  },
  controlledDrugAccess: 'Controlled drug access [placeholder]',
  accessOption: {
    all: 'All [placeholder]',
    with: 'With controlled drug permissions [placeholder]',
    without: 'Without controlled drug permissions [placeholder]',
  },
  /** Pill labels (§4.11): "Role: Veterinarian", "Controlled drug access: With". */
  rolePill: (role: Role) => `Role: ${ROLE_FULL[role]} [placeholder]`,
  accessPill: (withAccess: boolean) =>
    `Controlled drug access: ${withAccess ? 'With' : 'Without'} [placeholder]`,
  removeRolePill: (role: Role) => `Remove filter: Role, ${ROLE_FULL[role]} [placeholder]`,
  removeAccessPill: (withAccess: boolean) =>
    `Remove filter: Controlled drug access, ${withAccess ? 'With' : 'Without'} [placeholder]`,
  clearAll: 'Clear all [placeholder]',
  activeAccounts: (n: number) => `[placeholder] ${n} active accounts`,
  activeAccountsOf: (m: number, n: number) => `[placeholder] ${m} of ${n} active accounts`,
  deactivatedMatch: (m: number, n: number) =>
    `[placeholder] ${m} of ${n} deactivated accounts match.`,
  activeCaption: '[placeholder] Active accounts',
  deactivatedCaption: '[placeholder] Deactivated accounts',
  sortOption: {
    'role-asc': 'Role, Owner first [ph]',
    'role-desc': 'Role, Staff member first [ph]',
    'name-asc': 'Name, A to Z [ph]',
    'name-desc': 'Name, Z to A [ph]',
  },
  /** Status announcement after a sort change, e.g. "Sorted by role, Owner first" (§4.11). */
  sortedBy: {
    'role-asc': '[placeholder] Sorted by role, Owner first',
    'role-desc': '[placeholder] Sorted by role, Staff member first',
    'name-asc': '[placeholder] Sorted by name, A to Z',
    'name-desc': '[placeholder] Sorted by name, Z to A',
  },
  noActiveMatch: '[placeholder] No active accounts match',
  noActiveMatchButDeactivated: (m: number) =>
    `[placeholder] No active accounts match. ${m} deactivated ${m === 1 ? 'account matches' : 'accounts match'}.`,
  clearSearchAndFilters: 'Clear search and filters [placeholder]',
  deactivatedSection: (n: number) => `Deactivated accounts (${n}) [placeholder]`,
  deactivatedSectionOf: (m: number, n: number) =>
    `Deactivated accounts (${m} of ${n} match) [placeholder]`,
  noDeactivatedMatch: '[placeholder] No deactivated accounts match',
  filtersAndSort: 'Filters and sort [placeholder]',
  sortBy: 'Sort by [placeholder]',
  noOtherAccountsTitle: '[placeholder] No other accounts yet',
  noOtherAccountsLine: '[placeholder: one muted line]',
  accountHistory: 'Account history [placeholder]',
  name: ph('Name'),
  loginEmail: ph('Login email'),
  role: ph('Role'),
  isVetQuestion: 'Is this person a veterinarian? [placeholder]',
  isVetHelp: '[ph] Required when the role is IM. Nothing is pre-selected.',
  chooseYesNo: '[ph] Choose yes or no',
  chooseYesNoSummary: '[ph] Choose whether this person is a veterinarian',
  temporaryPassword: ph('Temporary password'),
  newTemporaryPassword: ph('New temporary password'),
  clinicReadOnly: (clinic: string) => `[placeholder] Clinic: ${clinic}`,
  countStartsOff: '[placeholder] Count permission starts off',
  newRoleFor: (name: string) => `New role for ${name} [placeholder]`,
  auditNoteAccount: '[placeholder] This change is recorded in the account history.',
  auditNoteSettings: '[placeholder] This change is recorded in the settings history',
  saveChanges: ph('Save changes'),
  veterinarian: ph('Veterinarian'),
  countPermission: ph('Count permission'),
  temporaryPasswordSection: ph('Temporary password'),
  tempStatusValid: (when: string, until: string) =>
    `[ph] Not changed yet. Set ${when}; valid until ${until} (clinic time)`,
  tempStatusExpired: (when: string) =>
    `[ph] Not changed yet. Set ${when}; expired after 7 days (clinic time)`,
  setNewTemporaryPassword: 'Set a new temporary password [placeholder]',
  accountStatus: ph('Account status'),
  deactivate: ph('Deactivate'),
  reactivate: ph('Reactivate'),
  deleteAccount: ph('Delete account'),
  hasRecords: '[placeholder] Has records, so it can be deactivated but not deleted',
  countWillTurnOff: '[placeholder] Count permission will turn off',
  vetStartsNo: '[placeholder] Veterinarian: starts at No',
  vetStartsYes: '[placeholder: Veterinarian starts at Yes]',
  vetFixedYes: '[placeholder: Veterinarian fixed Yes]',
  setTempTitle: (name: string) => `Set a new temporary password for ${name}? [placeholder]`,
  setTempLine:
    '[placeholder] Their current temporary password stops working. The new one is valid for 7 days, and they must change it when they first sign in.',
  setTempAudit: (you: string) =>
    `[placeholder] Recorded in the account history as 'Temporary password set by ${you}'. The password isn't recorded.`,
  setTempButton: 'Set temporary password [placeholder]',
  deactivateTitle: (name: string) => `Deactivate ${name}? [placeholder]`,
  deactivateLine: '[placeholder: they can’t sign in; their name stays on every record]',
  countTurnsOff: '[placeholder] Count permission turns off',
  reactivateTitle: (name: string) => `Reactivate ${name}? [placeholder]`,
  reactivateLine: '[placeholder: they can sign in again with their existing password]',
  deleteTitle: (name: string) => `Delete ${name}'s account? [placeholder]`,
  deleteLine:
    '[placeholder: offered only because the account never recorded anything; the deletion line stays]',
  saved: {
    accountAdded: (name: string) => `[placeholder: account added] ${name}`,
    accountSaved: (name: string) => `[placeholder: changes saved] ${name}`,
    tempSet: (name: string) => `[placeholder: temporary password set] ${name}`,
    // LAYOUT-014 §4.10 banners
    deactivated: (name: string) =>
      `[placeholder] ${name} deactivated. Their account is now under Deactivated accounts.`,
    reactivated: (name: string) => `[placeholder] ${name} reactivated. They can sign in again.`,
    deleted: (name: string) => `[placeholder: account deleted] ${name}`,
    clinicDetails: '[placeholder] Clinic details saved',
    drugAdded: (drug: string) => `[placeholder: drug added] ${drug}`,
    drugRemoved: (drug: string) => `[placeholder: drug removed] ${drug}`,
    clinicAdded: (clinic: string) => `[placeholder: clinic added] ${clinic}`,
    notification: (clinic: string, setting: string, on: string) =>
      `[placeholder: saved] ${clinic} – ${setting}: ${on}`,
    imSaved: (clinic: string) => `[placeholder: IM saved] ${clinic}`,
  },

  // LAYOUT-017 rev 3: the Role radio group, the IM guard rails and the confirmations. Every
  // string is the spec's [placeholder] / [ph] text; Content owns the final words.
  roleOption: (role: Role) => ph(ROLE_LABELS[role]),
  chooseARole: '[ph] Choose a role',
  imUnavailableNote: (im: string) =>
    `Reassign ${im} before assigning a new Inventory manager [placeholder]`,
  roleChangeTitle: (name: string) => `Change ${name}'s role? [placeholder]`,
  currentRole: 'Current role [ph]',
  newRole: 'New role [ph]',
  whatHappens: 'What happens [placeholder]',
  noImUntilAssigned: (clinic: string) =>
    `[ph] ${clinic} will have no Inventory manager until you assign one.`,
  youHaveImDuties: '[ph] Until then, you have the Inventory manager’s duties and notifications.',
  stopsImTasks: (name: string) =>
    `[ph] ${name} stops having the Inventory manager’s tasks and gets the new role’s access.`,
  vetFixedAtYes: '[placeholder] Veterinarian: fixed at Yes',
  imCanThenBeChosen: '[ph] Inventory manager can then be chosen for anyone in this clinic.',
  imRoleAvailableNow: '[ph] The Inventory manager role becomes available to assign right away.',
  changeRoleTo: (role: Role) => `Change role to ${ROLE_LABELS[role]} [placeholder]`,
  reactivateIntro: {
    i: (name: string, clinic: string, im: string) =>
      `[ph] ${name} was the Inventory manager. ${clinic} now has one: ${im}. Choose a different role to reactivate them.`,
    ii: (name: string, clinic: string) =>
      `[ph] Choose ${name}’s role to reactivate them. ${clinic} has no Inventory manager right now.`,
    iii: (name: string) => `[ph] Choose ${name}’s role to reactivate them.`,
  },
  roleAfterReactivating: 'Role after reactivating [placeholder]',
  wasRole: (role: Role) => `Was: ${ROLE_LABELS[role]} [placeholder]`,
  chooseRoleToReactivate: (name: string) => `[ph] Choose a role to reactivate ${name}`,
  chooseRoleFor: (name: string) => `[ph] Choose a role for ${name}`,
  vetAsRecorded: (isVet: boolean) =>
    `[placeholder] Veterinarian: ${isVet ? 'Yes' : 'No'}, as recorded`,
  becomeIm: (clinic: string) =>
    `[ph] They become ${clinic}’s Inventory manager. Its duties and notifications move from you to them.`,
  reactivateAs: (role: Role) => `Reactivate as ${ROLE_LABELS[role]} [placeholder]`,
  imExistsRefusal: (clinic: string, im: string) =>
    `[ph] ${clinic} already has an Inventory manager: ${im}. The choices have been updated.`,
  imChangedRefusal: (clinic: string) =>
    `[ph] ${clinic}’s Inventory manager changed since you opened this. The choices have been updated.`,
  // Owner demo amendment (2026-10-04): update_account refuses a role change on a deactivated
  // account (pvs:role_change_deactivated). Wording is Content's.
  roleChangeDeactivatedRefusal:
    '[placeholder: deactivated account, its role is chosen only when reactivating]',
  // Owner amendment (2026-10-04, 10:47 CT): update_account refuses a vet-flag change on a
  // deactivated account (pvs:vet_flag_change_deactivated). Wording is Content's.
  vetFlagChangeDeactivatedRefusal:
    '[placeholder: deactivated account, its veterinarian flag is locked until reactivated]',
  roleChangedRefusal: (name: string) =>
    `[ph] ${name}’s role changed since you opened this. Close and open it again.`,
  // Success banners (§4.4, §4.6, §4.7 row 10, §4.15)
  swapSuccess: (name: string, role: Role, clinic: string) =>
    `[ph] ${name} is now ${ROLE_LABELS[role]}. ${clinic} has no Inventory manager. You have its duties and notifications.`,
  deactivatedImSuccess: (name: string, clinic: string) =>
    `[placeholder] ${name} deactivated. ${clinic} has no Inventory manager. You have its duties and notifications.`,
  reactivatedAs: (name: string, role: Role) =>
    `[placeholder] ${name} reactivated as ${ROLE_LABELS[role]}. They can sign in again.`,
  // S7 Manage IM, an active IM (§4.15)
  currentImLabel: 'Current Inventory manager [placeholder]',
  reassignBeforeAssigning: (im: string) =>
    `[placeholder] Reassign ${im} before assigning a new Inventory manager.`,
  removeAsIm: 'Remove as Inventory manager [placeholder]',
  chooseNewRoleFor: (im: string) => `[ph] Choose a new role for ${im}`,

  // LAYOUT-016 rev 2: Account history with a date range
  historyHeading: (n: number, scope: HistoryScope) =>
    `Account history (${n} ${scopeText(scope)}) [placeholder]`,
  historyHeadingAllTime: (n: number) => `Account history (${n}, all time) [placeholder]`,
  historyCount: (n: number, scope: HistoryScope) =>
    `[placeholder] ${n} changes ${scopeText(scope)}${n ? ', newest first' : ''}`,
  historyCountAllTime: (n: number) =>
    `[placeholder] ${n} changes, all time${n ? ', newest first' : ''}`,
  historyShowing: (m: number, n: number, scope: HistoryScope) =>
    `[placeholder] Showing ${m} of ${n} changes ${scopeText(scope)}, newest first`,
  historyShowingAllTime: (m: number, n: number) =>
    `[placeholder] Showing ${m} of ${n} changes, all time, newest first`,
  historyEmpty: (scope: HistoryScope) => `[placeholder] No account changes ${scopeText(scope)}`,
  historyTryLonger: '[placeholder] Try a longer date range.',
  showAllTime: 'Show all time [placeholder]',
  dateRange: 'Date range [placeholder]',
  rangeOption: {
    last_7: 'Last 7 days [placeholder]',
    last_30: 'Last 30 days [placeholder]',
    last_90: 'Last 90 days [placeholder]',
    this_year: 'This year [placeholder]',
    all_time: 'All time [placeholder]',
    custom: 'Custom range [placeholder]',
  },
  customRangeLegend: '[placeholder] Custom date range',
  dateFrom: 'From [placeholder]',
  dateTo: 'To [placeholder]',
  dateHint: '[ph] e.g. [date format TBD]',
  applyRange: 'Apply range [placeholder]',
  chooseDate: (field: 'From' | 'To') => `Choose ${field} date [placeholder]`,
  chooseDateSelected: (field: 'From' | 'To', date: string) =>
    `Choose ${field} date [placeholder], selected ${date} [placeholder]`,
  previousMonth: 'Previous month [ph]',
  nextMonth: 'Next month [ph]',
  monthHeading: (y: number, m: number) =>
    `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${y} [placeholder]`,
  dateError: {
    empty: (f: 'From' | 'To') => `[ph] Enter a ${f} date`,
    unreadable: (f: 'From' | 'To') => `[ph] Enter ${f} as a date, e.g. [date format TBD]`,
    not_real: (f: 'From' | 'To') => `[ph] ${f} must be a real date`,
    after_today: (f: 'From' | 'To') => `[ph] ${f} can’t be after today`,
    before_first_day: (f: 'From' | 'To', firstDay: string) =>
      `[ph] ${f} can’t be before ${firstDay}, when this clinic was added`,
    order: () => '[ph] To must be the same as or after From',
  },

  history: {
    account_added: ph('Account added'),
    role_changed: ph('Role'),
    vet_flag_changed: ph('Veterinarian'),
    count_permission_changed: ph('Count permission'),
    deactivated: ph('Deactivated'),
    reactivated: ph('Reactivated'),
    deleted: ph('Account deleted'),
    im_assigned: ph('IM assigned'),
    im_replaced: ph('IM replaced'),
    im_removed: ph('IM removed'),
    temporary_password_set: (name: string) => `[ph] Temporary password set by ${name}`,
    clinic_added: ph('Clinic added'),
    setting_changed: '',
    controlled_drug_added: ph('Added to clinic list'),
    controlled_drug_removed: ph('Removed from clinic list'),
    notification_toggled: ph('Notification'),
  } as Record<string, string | ((name: string) => string)>,
  fields: {
    name: ph('Clinic name'),
    address: ph('Clinic address'),
    dea_number: ph('DEA registration number'),
    warning_window_days: ph('Default expiration warning window'),
    time_zone: '[ph] Time zone',
    notify_low_stock: ph('Low-stock notifications'),
    notify_expiring: ph('Expiring notifications'),
    role: ph('Role'),
    is_vet: ph('Veterinarian'),
    count_permission: ph('Count permission'),
    status: ph('Status'),
    schedule: ph('Schedule'),
    units_per_container: ph('Units per container'),
    finished_form: ph('Finished form'),
    reorder_point: ph('Reorder point'),
  } as Record<string, string>,

  // S6 Clinic settings
  settingsTitle: 'Clinic settings [placeholder]',
  clinicDetails: 'Clinic details [placeholder]',
  clinicName: ph('Clinic name'),
  clinicAddress: ph('Clinic address'),
  deaNumber: ph('DEA registration number'),
  deaHelp: '[ph] 2 letters then 7 digits. Capitals, spaces and hyphens are tidied for you.',
  warningWindowField: ph('Default expiration warning window'),
  windowHelp: '[ph] Whole days, 1 or more',
  daysSuffix: 'days [placeholder]',
  timeZone: 'Clinic time zone [placeholder]',
  timeZoneHelp: "[ph] Sets the clinic's 'today' for expiry tags and the times shown here.",
  timeZoneHelpAdd: "[ph] Sets the clinic's 'today' for expiry tags. Starts on US Central.",
  saveClinicDetails: 'Save clinic details [placeholder]',
  controlledList: 'Clinic controlled list [placeholder]',
  controlledListHelp: '[placeholder: help line]',
  addDrug: 'Add drug [placeholder]',
  removeFromList: ph('Remove from list'),
  removeEntries: 'Removed entries [placeholder]',
  noClinicDrugsTitle: '[placeholder] No clinic-added drugs',
  noClinicDrugsLine: '[placeholder: one muted line]',
  settingsHistory: 'Settings history [placeholder]',
  drugName: ph('Drug name'),
  scheduleField: ph('Schedule'),
  reason: ph('Reason'),
  chooseSchedule: '[placeholder: schedule required]',
  removeDrugTitle: (drug: string) => `Remove ${drug} from the clinic list? [placeholder]`,
  removeDrugKeeps: '[placeholder] Its add and remove history stays visible',
  enterName: '[placeholder: name required]',
  enterEmailField: '[placeholder: email required]',
  enterClinicName: '[placeholder: clinic name required]',
  enterAddress: '[placeholder: address required]',
  enterDea: '[placeholder: DEA number required]',
  deaShape: '[ph] Enter 2 letters then 7 digits',
  enterWindow: '[ph] Enter a whole number, 1 or more',
  chooseTimeZone: '[ph] Choose a time zone',
  enterDrugName: '[placeholder: drug name required]',
  enterReason: '[placeholder: reason required]',

  // S7 Clinics
  clinicsTitle: 'Clinics [placeholder]',
  addClinic: 'Add clinic [placeholder]',
  noImBadge: 'No IM: Owner covers [placeholder]',
  notificationsHelp:
    '[placeholder] Notification settings are saved now. Sending starts in a later release.',
  addClinicLine:
    '[placeholder] Low-stock and expiring notifications start on. No IM yet: you cover it.',
  manageImTitle: (clinic: string) => `Inventory manager for ${clinic} [placeholder]`,
  noImLine: '[placeholder] No IM. You cover its duties and notifications',
  assignIm: ph('Assign an IM'),
  chooseAccount: '[placeholder: choose an account]',
  noOtherAccounts:
    '[placeholder] This clinic has no other accounts yet. Add one in Users and roles',
  removeIm: ph('Remove'),
  imVetNote: '[placeholder: vet-flag rule note, wording is Content’s]',
  save: ph('Save'),
  toggleName: (setting: string, clinic: string) => `${setting} – ${clinic}`,
} as const;

export type PasswordMessageKey =
  | 'password_empty'
  | 'confirm_empty'
  | 'password_too_short'
  | 'password_too_long'
  | 'password_too_long_to_store'
  | 'confirm_mismatch'
  | 'password_same_as_temporary';
