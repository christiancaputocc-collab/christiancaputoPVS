/**
 * Every on-screen label, as approved in COPY-021 Rev 2 (PVS Content Writer; approved by the owner
 * 2026-10-04 14:18 CT). The file keeps its name and the `P` export so no screen changes; the
 * strings are now the approved wording, not placeholders. Wording comes only from the deck: change
 * a line here only through a new copy deck.
 *
 * DEA draft, pending review: the keys in DEA_DRAFT_PENDING_REVIEW below are the deck's legal/DEA
 * lines ("⚠ DRAFT — pending professional review"). They are in exactly as the deck has them, but
 * they are drafts until the owner confirms the professional review (a before-launch blocker).
 */
import { ROLE_LABELS, type Role } from './roles';

/**
 * DEA draft, pending review (COPY-021 Rev 2 §5, owner questions 6 and 7). Paths into `P`; the last
 * one, `countPermissionHelp`, is the deck's new string N1. Don't ship these until reviewed.
 */
export const DEA_DRAFT_PENDING_REVIEW = [
  'col.schedule',
  'col.countPermission',
  'productGroups.non_controlled_drug',
  'productGroups.controlled_drug',
  'schedule',
  'finishedForm',
  'unitsPerContainer',
  'movementReasons.received',
  'movementReasons.count_correction',
  'movementReasons.waste',
  'movementReasons.expired',
  'movementReasons.broken',
  'movementReasons.dispensed',
  'roleTag.withRemainder',
  'roleTag.withoutRemainder',
  'roleTag.tooltip',
  'roleFilterOption.technician_controlled',
  'roleFilterOption.technician',
  'controlledDrugAccess',
  'accessOption.with',
  'accessOption.without',
  'accessPill',
  'removeAccessPill',
  'countPermission',
  'hasRecords',
  'deactivateLine',
  'deleteLine',
  'saved.drugAdded',
  'saved.drugRemoved',
  'history.count_permission_changed',
  'history.controlled_drug_added',
  'history.controlled_drug_removed',
  'fields.dea_number',
  'fields.count_permission',
  'fields.schedule',
  'fields.units_per_container',
  'fields.finished_form',
  'deaNumber',
  'deaHelp',
  'controlledList',
  'controlledListHelp',
  'addDrug',
  'removeFromList',
  'noClinicDrugsTitle',
  'noClinicDrugsLine',
  'scheduleField',
  'chooseSchedule',
  'removeDrugTitle',
  'removeDrugKeeps',
  'enterDea',
  'deaShape',
  'enterDrugName',
  'countPermissionHelp',
] as const;

/**
 * LAYOUT-016 §4.3: the range a history count or empty state names. Its wording only ever
 * appears inside the strings below ("Account history (12 in the last 90 days)"), never on its
 * own. Custom ranges carry dates already in the display format ("Oct 9, 2026").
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
/** COPY-021 §10: singular forms ("1 change"). */
const changes = (n: number) => (n === 1 ? '1 change' : `${n} changes`);

export const P = {
  // Brand and shell (G1)
  logoAlt: 'Pyrenees Veterinary Solutions',
  clinic: 'Clinic',
  switchClinic: 'Switch clinic',
  switchShort: 'Switch',
  signOut: 'Sign out',
  account: 'Account',
  menu: 'Menu',
  mainNav: 'Main',
  skipToContent: 'Skip to main content',
  nav: {
    inventory: 'Inventory',
    users: 'Users and roles',
    settings: 'Clinic settings',
    clinics: 'Clinics',
  },
  close: 'Close',
  cancel: 'Cancel',
  saving: 'Saving…',
  loading: 'Loading',
  stillLoading: 'Still loading…',
  tryAgain: 'Try again',
  showMore: 'Show more',
  loadFailed: 'This couldn’t load. Check your connection, then try again.',
  noConnection: 'No connection. Changes can’t be saved until you’re back online.',
  signedOut: 'You’ve been signed out. Sign in again to continue.',
  notAvailableTitle: 'Page not available',
  notAvailableLine: 'This page doesn’t exist, or your account can’t open it.',
  goToInventory: 'Go to Inventory',
  desktopOnly: 'You can open this page on a computer.',
  serverRefusal: 'That didn’t go through, and nothing was changed. Try again.',
  errorSummaryTitle: 'There’s a problem',
  dash: '—',

  // S1 Sign in, reset request, reset web page
  signInTitle: 'Sign in',
  signInButton: 'Sign in',
  signingIn: 'Signing in…',
  email: 'Email',
  password: 'Password',
  show: 'Show',
  hide: 'Hide',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  forgotPassword: 'Forgot your password?',
  signInRefused: 'That email and password didn’t work. Check them and try again.',
  enterEmail: 'Enter your email',
  enterSignInPassword: 'Enter your password',
  backToSignIn: 'Back to sign in',
  resetTitle: 'Reset your password',
  resetHelp: 'Enter the email you sign in with, and you’ll get a link to set a new password.',
  sendResetLink: 'Send reset link',
  sending: 'Sending…',
  linkSentTitle: 'Check your email',
  linkSent:
    'If an account uses that email, a link to set a new password is on its way. If it doesn’t arrive in a few minutes, check your spam folder.',
  setNewPasswordTitle: 'Set a new password',
  forAccount: (email: string) => `For ${email}`,
  newPassword: 'New password',
  confirmNewPassword: 'Confirm new password',
  savePassword: 'Save password',
  passwordSavedTitle: 'Password saved',
  passwordSavedSignIn:
    'You can now sign in with your new password in the Pyrenees Veterinary Solutions phone app or on a computer.',
  goToSignIn: 'Go to sign in',
  linkNoLongerWorks:
    'This link has expired or was already used. Send a new link to reset your password.',
  sendNewLink: 'Send a new link',

  // Password help and messages (G4.2b)
  helpResetPassword: 'Use 12 to 64 characters.',
  helpS1bPassword: 'Use 12 to 64 characters. It can’t be your temporary password.',
  helpTemporaryPassword:
    'Use 12 to 64 characters. It works for 7 days. Give it to the person yourself; they’ll replace it when they first sign in.',
  helpNewTemporaryPassword: 'Use 12 to 64 characters. Give it to the person yourself.',
  password_empty: 'Enter a password',
  confirm_empty: 'Enter the password again',
  password_too_short: 'Use at least 12 characters',
  password_too_long: 'Use 64 characters or fewer',
  /** F30: over 72 UTF-8 bytes (build-011 HANDOFF §4). */
  password_too_long_to_store:
    'Too long to save. Accented letters and emoji take extra space, so shorten it.',
  confirm_mismatch: 'The passwords don’t match',
  password_same_as_temporary: 'Choose a password that’s different from your temporary one',

  // S1b
  s1bTitle: 'Choose your own password',
  s1bIntro: 'You signed in with a temporary password. Choose your own to continue.',
  signedInAs: (email: string) => `Signed in as ${email}`,
  saveAndContinue: 'Save and continue',
  passwordSavedBanner: 'Password saved',

  // S2
  chooseClinicTitle: 'Choose a clinic',
  switchClinicTitle: 'Switch clinic',
  switchClinicHelp: 'Choose a clinic. Every screen will then show that clinic’s records.',
  current: 'Current',
  nowViewing: (clinic: string) => `Now viewing ${clinic}`,

  // S3 Inventory
  inventoryTitle: 'Inventory',
  location: 'Location',
  productGroup: 'Product group',
  all: 'All',
  clearFilters: 'Clear filters',
  filters: 'Filters',
  apply: 'Apply',
  clear: 'Clear',
  removeFilter: (value: string) => `Remove filter: ${value}`,
  rowCount: (n: number) => (n === 1 ? '1 result' : `${n} results`),
  inventoryCaption: (clinic: string) => `Inventory for ${clinic}`,
  col: {
    item: 'Item',
    productGroup: 'Product group',
    schedule: 'Schedule',
    lot: 'Lot',
    location: 'Location',
    onHand: 'On hand',
    reorderPoint: 'Reorder point',
    status: 'Status',
    expires: 'Expires',
    when: 'When',
    who: 'By',
    whatChanged: 'What changed',
    oldValue: 'Before',
    newValue: 'After',
    reason: 'Reason',
    change: 'Change',
    lotLocation: 'Lot and location',
    field: 'What changed',
    name: 'Name',
    loginEmail: 'Sign-in email',
    role: 'Role',
    veterinarian: 'Veterinarian',
    countPermission: 'Count permission',
    actions: 'Actions',
    drugName: 'Drug name',
    addedByOn: 'Added',
    remove: 'Remove',
    addedRemoved: 'Added and removed',
    clinicName: 'Clinic',
    address: 'Address',
    inventoryManager: 'Inventory manager',
    lowStock: 'Low-stock notifications',
    expiring: 'Expiration notifications',
    manageIm: 'Manage Inventory manager',
  },
  noItemsTitle: 'No items yet',
  noItemsLine: 'Items will show here once they’re added.',
  noRowsMatch: 'No items match these filters',
  productGroups: {
    not_medication: 'Not a medication',
    non_controlled_drug: 'Non-controlled drug',
    controlled_drug: 'Controlled drug',
  },
  schedule: (s: string) => `Schedule ${s}`,
  tags: {
    expiring: 'Expiring',
    expired: 'Expired',
    below: 'Below reorder point',
  },

  // S4 Item detail
  backToInventory: 'Back to Inventory',
  itemDetails: 'Item details',
  lots: 'Lots',
  countHistory: 'Count history',
  itemHistory: 'Change history',
  unit: 'Unit',
  finishedForm: 'Finished form',
  unitsPerContainer: 'Units per container',
  warningWindow: 'Expiration warning',
  windowSource: {
    clinic_default: '(clinic default)',
    product: '(set for this item)',
  },
  days: (n: number) => (n === 1 ? '1 day' : `${n} days`),
  noLots: 'No lots recorded',
  noCountChanges: 'No count changes yet',
  noChanges: 'No changes yet',
  movementReasons: {
    received: 'Received',
    count_correction: 'Count correction',
    waste: 'Waste',
    expired: 'Expired',
    broken: 'Broken',
    dispensed: 'Dispensed',
  },

  // S5 Users and roles
  usersTitle: 'Users and roles',
  addAccount: 'Add account',
  manage: 'Manage',
  managedByOwner: 'Managed by the Owner',
  yes: 'Yes',
  no: 'No',
  on: 'On',
  off: 'Off',
  alwaysOn: 'Always on',
  active: 'Active',
  deactivated: 'Deactivated',
  removed: 'Removed',
  // S5 list, LAYOUT-014 rev 2 (role tags, search, filter, sort, Deactivated section).
  roleTag: {
    /** Visually hidden remainder of the tag's accessible name (§4.9). */
    withRemainder: ', with controlled permissions',
    withoutRemainder: ', without controlled permissions',
    /** Tooltip text (§4.1, §4.5): the full role in words. */
    tooltip: (short: string, controlled: boolean) =>
      `${short}, ${controlled ? 'with' : 'without'} controlled permissions`,
    unknown: 'Role unknown',
  },
  searchByName: 'Search by name or email',
  searchPlaceholder: 'Name or email',
  clearSearch: 'Clear search',
  allRoles: 'All roles',
  /** Role filter options: the canon role names (decision 6), so the two Technicians aren't ambiguous. */
  roleFilterOption: {
    owner: ROLE_LABELS.owner,
    inventory_manager: ROLE_LABELS.inventory_manager,
    veterinarian: ROLE_LABELS.veterinarian,
    technician_controlled: ROLE_LABELS.technician_controlled,
    technician: ROLE_LABELS.technician,
    staff_member: ROLE_LABELS.staff_member,
  },
  controlledDrugAccess: 'Controlled drug access',
  accessOption: {
    all: 'All',
    with: 'With controlled permissions',
    without: 'Without controlled permissions',
  },
  /** Pill labels (§4.11): "Role: Veterinarian", "Controlled drug access: With". */
  rolePill: (role: Role) => `Role: ${ROLE_LABELS[role]}`,
  accessPill: (withAccess: boolean) => `Controlled drug access: ${withAccess ? 'With' : 'Without'}`,
  removeRolePill: (role: Role) => `Remove filter: Role, ${ROLE_LABELS[role]}`,
  removeAccessPill: (withAccess: boolean) =>
    `Remove filter: Controlled drug access, ${withAccess ? 'With' : 'Without'}`,
  clearAll: 'Clear all',
  activeAccounts: (n: number) => (n === 1 ? '1 active account' : `${n} active accounts`),
  activeAccountsOf: (m: number, n: number) => `${m} of ${n} active accounts`,
  deactivatedMatch: (m: number, n: number) => `${m} of ${n} deactivated accounts match.`,
  activeCaption: 'Active accounts',
  deactivatedCaption: 'Deactivated accounts',
  sortOption: {
    'role-asc': 'Role, Owner first',
    'role-desc': 'Role, Staff member first',
    'name-asc': 'Name, A to Z',
    'name-desc': 'Name, Z to A',
  },
  /** Status announcement after a sort change, e.g. "Sorted by role, Owner first" (§4.11). */
  sortedBy: {
    'role-asc': 'Sorted by role, Owner first',
    'role-desc': 'Sorted by role, Staff member first',
    'name-asc': 'Sorted by name, A to Z',
    'name-desc': 'Sorted by name, Z to A',
  },
  noActiveMatch: 'No active accounts match',
  noActiveMatchButDeactivated: (m: number) =>
    `No active accounts match. ${m} deactivated ${m === 1 ? 'account matches' : 'accounts match'}.`,
  clearSearchAndFilters: 'Clear search and filters',
  deactivatedSection: (n: number) => `Deactivated accounts (${n})`,
  deactivatedSectionOf: (m: number, n: number) => `Deactivated accounts (${m} of ${n} match)`,
  noDeactivatedMatch: 'No deactivated accounts match',
  filtersAndSort: 'Filters and sort',
  sortBy: 'Sort by',
  noOtherAccountsTitle: 'No other accounts yet',
  noOtherAccountsLine: 'Add an account for each person who uses the program at this clinic.',
  accountHistory: 'Account history',
  name: 'Name',
  loginEmail: 'Sign-in email',
  role: 'Role',
  isVetQuestion: 'Is this person a veterinarian?',
  isVetHelp: 'Required for an Inventory manager.',
  chooseYesNo: 'Choose yes or no',
  chooseYesNoSummary: 'Choose whether this person is a veterinarian',
  temporaryPassword: 'Temporary password',
  newTemporaryPassword: 'New temporary password',
  clinicReadOnly: (clinic: string) => `Clinic: ${clinic}`,
  countStartsOff: 'Count permission starts off.',
  newRoleFor: (name: string) => `New role for ${name}`,
  auditNoteAccount: 'This change is saved in the account history.',
  auditNoteSettings: 'This change is saved in the settings history.',
  saveChanges: 'Save changes',
  veterinarian: 'Veterinarian',
  countPermission: 'Count permission',
  /** COPY-021 N1 (new key): help under the Count permission switch in Manage account. */
  countPermissionHelp:
    'Lets this person do period counts, DEA inventory and count corrections on controlled drugs.',
  temporaryPasswordSection: 'Temporary password',
  tempStatusValid: (when: string, until: string) =>
    `Not changed yet. Set ${when}. Works until ${until} (clinic time).`,
  tempStatusExpired: (when: string) =>
    `Not changed yet. Set ${when}. Expired after 7 days (clinic time).`,
  setNewTemporaryPassword: 'Set a new temporary password',
  accountStatus: 'Account status',
  deactivate: 'Deactivate',
  reactivate: 'Reactivate',
  deleteAccount: 'Delete account',
  hasRecords: 'This account has records, so it can be deactivated but not deleted.',
  countWillTurnOff: 'Count permission will turn off.',
  vetStartsNo: 'Veterinarian starts at No.',
  vetStartsYes: 'Veterinarian stays at Yes.',
  vetFixedYes: 'Veterinarian is always Yes for this role.',
  setTempTitle: (name: string) => `Set a new temporary password for ${name}?`,
  setTempLine:
    'Their current temporary password will stop working. The new one works for 7 days, and they’ll replace it when they first sign in.',
  setTempAudit: (you: string) =>
    `The account history will show ‘Temporary password set by ${you}’. The password itself isn’t saved there.`,
  setTempButton: 'Set temporary password',
  deactivateTitle: (name: string) => `Deactivate ${name}?`,
  deactivateLine: 'They won’t be able to sign in. Their name stays on every record they made.',
  countTurnsOff: 'Count permission turns off.',
  reactivateTitle: (name: string) => `Reactivate ${name}?`,
  reactivateLine: 'They can sign in again with their existing password.',
  deleteTitle: (name: string) => `Delete ${name}’s account?`,
  deleteLine:
    'This account never recorded anything, so it can be deleted. This can’t be undone. A line recording the deletion stays in the account history.',
  saved: {
    accountAdded: (name: string) => `Account added for ${name}.`,
    accountSaved: (name: string) => `Changes saved for ${name}.`,
    tempSet: (name: string) => `New temporary password set for ${name}.`,
    // LAYOUT-014 §4.10 banners
    deactivated: (name: string) =>
      `${name} deactivated. Their account is now under Deactivated accounts.`,
    reactivated: (name: string) => `${name} reactivated. They can sign in again.`,
    deleted: (name: string) => `${name}’s account deleted.`,
    clinicDetails: 'Clinic details saved.',
    drugAdded: (drug: string) => `${drug} added to the clinic controlled list.`,
    drugRemoved: (drug: string) => `${drug} removed from the clinic controlled list.`,
    clinicAdded: (clinic: string) => `${clinic} added.`,
    notification: (clinic: string, setting: string, on: string) =>
      `${setting} for ${clinic}: ${on}.`,
    imSaved: (clinic: string) => `Inventory manager saved for ${clinic}.`,
  },

  // LAYOUT-017 rev 3: the Role radio group, the IM guard rails and the confirmations.
  roleOption: (role: Role) => ROLE_LABELS[role],
  chooseARole: 'Choose a role',
  imUnavailableNote: (name: string) => `Reassign ${name} before assigning a new Inventory manager.`,
  roleChangeTitle: (name: string) => `Change ${name}’s role?`,
  currentRole: 'Current role',
  newRole: 'New role',
  whatHappens: 'What happens next',
  noImUntilAssigned: (clinic: string) =>
    `${clinic} will have no Inventory manager until you assign one.`,
  youHaveImDuties: 'Until then, you have the Inventory manager’s duties and notifications.',
  stopsImTasks: (name: string) =>
    `${name} will no longer have the Inventory manager’s duties, and will get the new role’s access.`,
  vetFixedAtYes: 'Veterinarian is always Yes for this role.',
  imCanThenBeChosen: 'You can then make anyone at this clinic the Inventory manager.',
  imRoleAvailableNow: 'You can assign the Inventory manager role again right away.',
  changeRoleTo: (role: Role) => `Change role to ${ROLE_LABELS[role]}`,
  reactivateIntro: {
    i: (name: string, clinic: string, im: string) =>
      `${name} was the Inventory manager. ${clinic} now has a new one: ${im}. Choose a different role to reactivate ${name}.`,
    ii: (name: string, clinic: string) =>
      `Choose a role to reactivate ${name}. ${clinic} has no Inventory manager right now.`,
    iii: (name: string) => `Choose a role to reactivate ${name}.`,
  },
  roleAfterReactivating: 'Role after reactivating',
  wasRole: (role: Role) => `Previous role: ${ROLE_LABELS[role]}`,
  chooseRoleToReactivate: (name: string) => `Choose a role to reactivate ${name}`,
  chooseRoleFor: (name: string) => `Choose a role for ${name}`,
  vetAsRecorded: (isVet: boolean) => `Veterinarian: ${isVet ? 'Yes' : 'No'}, as recorded`,
  becomeIm: (clinic: string) =>
    `They’ll become ${clinic}’s Inventory manager. Its duties and notifications move from you to them.`,
  reactivateAs: (role: Role) => `Reactivate as ${ROLE_LABELS[role]}`,
  imExistsRefusal: (clinic: string, im: string) =>
    `${clinic} already has an Inventory manager: ${im}. The choices have been updated.`,
  imChangedRefusal: (clinic: string) =>
    `${clinic}’s Inventory manager changed while you had this open. The choices have been updated.`,
  // Owner demo amendment (2026-10-04): update_account refuses a role change on a deactivated
  // account (pvs:role_change_deactivated).
  roleChangeDeactivatedRefusal:
    'This account is deactivated, so its role can’t be changed. Choose a new role when you reactivate it.',
  // Owner amendment (2026-10-04, 10:47 CT): update_account refuses a vet-flag change on a
  // deactivated account (pvs:vet_flag_change_deactivated).
  vetFlagChangeDeactivatedRefusal:
    'This account is deactivated, so Veterinarian can’t be changed until it’s reactivated.',
  roleChangedRefusal: (name: string) =>
    `${name}’s role changed while you had this open. Close this and open it again.`,
  // Success banners (§4.4, §4.6, §4.7 row 10, §4.15)
  swapSuccess: (name: string, role: Role, clinic: string) =>
    `${name} is now ${ROLE_LABELS[role]}. ${clinic} has no Inventory manager, so you have its duties and notifications.`,
  deactivatedImSuccess: (name: string, clinic: string) =>
    `${name} deactivated. ${clinic} has no Inventory manager, so you have its duties and notifications.`,
  reactivatedAs: (name: string, role: Role) =>
    `${name} reactivated as ${ROLE_LABELS[role]}. They can sign in again.`,
  // S7 Manage IM, an active IM (§4.15)
  currentImLabel: 'Current Inventory manager',
  reassignBeforeAssigning: (im: string) =>
    `Reassign ${im} before assigning a new Inventory manager.`,
  removeAsIm: 'Remove as Inventory manager',
  chooseNewRoleFor: (im: string) => `Choose a new role for ${im}`,

  // LAYOUT-016 rev 2: Account history with a date range
  historyHeading: (n: number, scope: HistoryScope) => `Account history (${n} ${scopeText(scope)})`,
  historyHeadingAllTime: (n: number) => `Account history (${n}, all time)`,
  historyCount: (n: number, scope: HistoryScope) =>
    `${changes(n)} ${scopeText(scope)}${n ? ', newest first' : ''}`,
  historyCountAllTime: (n: number) => `${changes(n)}, all time${n ? ', newest first' : ''}`,
  historyShowing: (m: number, n: number, scope: HistoryScope) =>
    `Showing ${m} of ${changes(n)} ${scopeText(scope)}, newest first`,
  historyShowingAllTime: (m: number, n: number) =>
    `Showing ${m} of ${changes(n)}, all time, newest first`,
  historyEmpty: (scope: HistoryScope) => `No account changes ${scopeText(scope)}`,
  historyTryLonger: 'Try a longer date range.',
  showAllTime: 'Show all time',
  dateRange: 'Date range',
  rangeOption: {
    last_7: 'Last 7 days',
    last_30: 'Last 30 days',
    last_90: 'Last 90 days',
    this_year: 'This year',
    all_time: 'All time',
    custom: 'Custom range',
  },
  customRangeLegend: 'Custom date range',
  dateFrom: 'From',
  dateTo: 'To',
  dateHint: 'For example, 10/02/2026',
  applyRange: 'Apply range',
  chooseDate: (field: 'From' | 'To') => `Choose ${field} date`,
  chooseDateSelected: (field: 'From' | 'To', date: string) =>
    `Choose ${field} date, selected ${date}`,
  previousMonth: 'Previous month',
  nextMonth: 'Next month',
  monthHeading: (y: number, m: number) =>
    `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${y}`,
  dateError: {
    empty: (f: 'From' | 'To') => `Enter a ${f} date`,
    unreadable: (f: 'From' | 'To') => `Enter the ${f} date like this: 10/02/2026`,
    not_real: (f: 'From' | 'To') => `${f} must be a real date`,
    after_today: (f: 'From' | 'To') => `${f} can’t be after today`,
    before_first_day: (f: 'From' | 'To', firstDay: string) =>
      `${f} can’t be before ${firstDay}, when this clinic was added`,
    order: () => 'To must be the same as or later than From',
  },

  history: {
    account_added: 'Account added',
    role_changed: 'Role',
    vet_flag_changed: 'Veterinarian',
    count_permission_changed: 'Count permission',
    deactivated: 'Deactivated',
    reactivated: 'Reactivated',
    deleted: 'Account deleted',
    im_assigned: 'Inventory manager assigned',
    im_replaced: 'Inventory manager replaced',
    im_removed: 'Inventory manager removed',
    temporary_password_set: (name: string) => `Temporary password set by ${name}`,
    clinic_added: 'Clinic added',
    setting_changed: '',
    controlled_drug_added: 'Added to clinic controlled list',
    controlled_drug_removed: 'Removed from clinic controlled list',
    notification_toggled: 'Notification',
  } as Record<string, string | ((name: string) => string)>,
  fields: {
    name: 'Clinic name',
    address: 'Clinic address',
    dea_number: 'DEA registration number',
    warning_window_days: 'Default expiration warning',
    time_zone: 'Time zone',
    notify_low_stock: 'Low-stock notifications',
    notify_expiring: 'Expiration notifications',
    role: 'Role',
    is_vet: 'Veterinarian',
    count_permission: 'Count permission',
    status: 'Status',
    schedule: 'Schedule',
    units_per_container: 'Units per container',
    finished_form: 'Finished form',
    reorder_point: 'Reorder point',
  } as Record<string, string>,

  // S6 Clinic settings
  settingsTitle: 'Clinic settings',
  clinicDetails: 'Clinic details',
  clinicName: 'Clinic name',
  clinicAddress: 'Clinic address',
  deaNumber: 'DEA registration number',
  deaHelp: '2 letters, then 7 numbers. Capitals, spaces and hyphens are fixed for you.',
  warningWindowField: 'Default expiration warning',
  windowHelp:
    'Number of days before a lot expires to mark it Expiring. Use a whole number, 1 or more.',
  daysSuffix: 'days',
  timeZone: 'Clinic time zone',
  timeZoneHelp: 'Sets what counts as ‘today’ for expiration tags, and the times shown here.',
  timeZoneHelpAdd: 'Sets what counts as ‘today’ for expiration tags. Starts on US Central.',
  saveClinicDetails: 'Save clinic details',
  controlledList: 'Clinic controlled list',
  controlledListHelp:
    'Drugs this clinic treats as controlled, in addition to the federal DEA list, for example to follow state law. A reason is required for each change.',
  addDrug: 'Add drug',
  removeFromList: 'Remove from list',
  removeEntries: 'Removed drugs',
  noClinicDrugsTitle: 'No drugs added by this clinic',
  noClinicDrugsLine: 'Add a drug here if your state controls it but the federal list doesn’t.',
  settingsHistory: 'Settings history',
  drugName: 'Drug name',
  scheduleField: 'Schedule',
  reason: 'Reason',
  chooseSchedule: 'Choose a schedule',
  removeDrugTitle: (drug: string) => `Remove ${drug} from the clinic controlled list?`,
  removeDrugKeeps: 'Its add and remove history stays visible.',
  enterName: 'Enter a name',
  enterEmailField: 'Enter an email address, like name@example.com',
  enterClinicName: 'Enter the clinic name',
  enterAddress: 'Enter the clinic address',
  enterDea: 'Enter the DEA registration number',
  deaShape: 'Enter 2 letters, then 7 numbers',
  enterWindow: 'Enter a whole number of days, 1 or more',
  chooseTimeZone: 'Choose a time zone',
  enterDrugName: 'Enter the drug name',
  enterReason: 'Enter a reason',

  // S7 Clinics
  clinicsTitle: 'Clinics',
  addClinic: 'Add clinic',
  noImBadge: 'No Inventory manager: Owner covers',
  notificationsHelp:
    'These settings are saved now. Notifications will start sending in a later release.',
  addClinicLine:
    'Low-stock and expiration notifications start on. Until you assign an Inventory manager, you cover that role.',
  manageImTitle: (clinic: string) => `Inventory manager for ${clinic}`,
  noImLine: 'No Inventory manager. You cover its duties and notifications.',
  assignIm: 'Assign an Inventory manager',
  chooseAccount: 'Choose an account',
  noOtherAccounts: 'This clinic has no other accounts yet. Add one in Users and roles.',
  removeIm: 'Remove',
  imVetNote:
    'If they’re a Veterinarian, that stays Yes. Otherwise it starts at No. You can change it later in Users and roles.',
  save: 'Save',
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
