/**
 * Every on-screen label, as approved in COPY-021 Rev 2 (PVS Content Writer; approved by the owner
 * 2026-10-04 14:18 CT). The file keeps its name and the `P` export so no screen changes; the
 * strings are now the approved wording, not placeholders. Wording comes only from the deck: change
 * a line here only through a new copy deck.
 *
 * DEA draft, pending review: the keys in DEA_DRAFT_PENDING_REVIEW below are the deck's legal/DEA
 * lines ("⚠ DRAFT — pending professional review"). They are in exactly as the deck has them, but
 * they are drafts until the owner confirms the professional review (a before-launch blocker).
 *
 * PVS-023/024/025: strings from COPY-023-024 Rev 2 (approved with recommendations by the owner
 * 2026-10-12 12:30 CT, CHANGELOG) are marked with their deck row (T1–T20, G1–G4). The deck's
 * future strings (G5–G11) and the optional `ownPasswordNote` (T19, replaced by the owner's
 * own-password decision) are not added; nothing shows them yet.
 *
 * PVS-023b: strings from COPY-023b (approved, owner 2026-10-12 14:18 CT; H2 and H3 approved 14:30
 * CT) are marked with their deck row (A1–A19, B1, B2, H1–H3). Owner 14:30 CT: the Owner's own
 * Manage row shows no pointer, so A21 `ownPasswordNote` is not added.
 *
 * PVS-027: strings from COPY-027 Rev 3 (APPROVED, owner 2026-10-13 10:06 CT) are marked with their
 * deck row (CS, AS, AC, R, S). The rows the deck marks "New, needs owner review" are in
 * COPY_027_OWNER_REVIEW below: built as worded, but the owner may still change them.
 */
import { itemInSentence, itemLabel, itemWithMaker } from './itemLabel';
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
  // PVS-028a, COPY-028a rev 3 section 6: 19 new keys, the item label pattern, and the two group hints.
  'renameLine',
  'reasonLocationDeleted',
  'ndc',
  'ndcHelp',
  'ndcShape',
  'strength',
  'strengthHelp',
  'enterStrength',
  'dosageForm',
  'dosageFormHelp',
  'enterDosageForm',
  'drugDetailsControlledNote',
  'unitsPerContainerHelp',
  'reasonTitle',
  'reasonHelpControlled',
  'fields.ndc',
  'fields.strength',
  'fields.dosage_form',
  'itemLabel',
  'productGroupHint.drug',
  'productGroupHint.controlled_drug',
  'drugDetailsHelp', // COPY-028b P5j (it joins the list with its ⚠ wording)
  // PVS-028a addendum, COPY-028b (APPROVED): unit list, class switch, federal list, override, P rows.
  'unitLists.controlled_drug',
  'leaveControlledBlocked',
  'scheduleSwitch',
  'scheduleSwitchTitle',
  'switchTo',
  'switchDate',
  'switchDateHelp',
  'enterSwitchDate',
  'switchDatePast',
  'reasonHelpSwitch',
  'federalCheckTitle',
  'federalOnName',
  'federalOnNdc',
  'federalOff',
  'federalOffAdvice',
  'federalListNote',
  'federalUnavailable',
  'switchIntoTitle',
  'switchInto.when',
  'switchInto.whenNow',
  'switchInto.log',
  'switchInto.access',
  'switchInto.reason',
  'switchInto.kept',
  'switchInto.leave',
  'switchOutTitle',
  'switchOut.when',
  'switchOut.whenNow',
  'switchOut.kept',
  'switchOut.log',
  'switchOut.accessDrug',
  'switchOut.accessOther',
  'switchOut.reason',
  'switchConfirmTitle',
  'switchIntoConfirm',
  'switchIntoConfirmNow',
  'switchOutConfirm',
  'switchOutConfirmNow',
  'scheduleSwitchConfirm',
  'switchNowConfirm',
  'pendingSwitchTitle',
  'pendingSwitchLine',
  'pendingSwitchReason',
  'pendingSwitchNoCancel',
  'cancelSwitch',
  'cancelSwitchTitle',
  'cancelSwitchLine',
  'keepSwitch',
  'pendingSwitchEditNote',
  'saved.switchScheduled',
  'saved.switchDone',
  'saved.switchCanceled',
  'history.switch_scheduled',
  'history.switch_canceled',
  'history.switch_done',
  'movementReasons.opening_balance',
  'switchReminder',
  'switchReminderToday',
  'switchRemindersMore',
  'reviewSwitch',
  'expirationDateHelp',
  'federalMatchRow',
  'federalListOneName',
  'federalListOneNdc',
  'federalMatchListOne',
  'federalMatchCheck',
  'federalMatchInferred',
  'federalMatchMulti',
  'exemptionAvailable',
  'exemptionReason',
  'exemptionReasonHelp',
  'enterExemptionReason',
  'switchOut.exemption',
  'switchOut.exemptionLogged',
  'switchOutConfirmExempt',
  'switchOutConfirmExemptNow',
  'exemptionLine',
  'history.switch_scheduled_exempt',
  'exemptionNotListed',
  'federalMatchMultiList',
  'reportSendFailed',
  'ndcScannedDiffers',
  'useScannedNdc',
  'barcodeNdcRead',
  'ndcFormatLegend',
  'ndcFormatHelp',
  'chooseNdcFormat',
  'ndcFormatOption',
  'ndcBarcodeUnreadable',
  'switchOutWarn.date',
  'switchOutWarn.log',
  'switchOutWarn.kept',
  'switchOutWarn.check',
  'switchDateToday',
  'chooseSwitchDate',
  'chooseSwitchDateSelected',
  'switchDateNotReal',
  'federalBlockTitle',
  'federalBlockLine',
  'federalDeaLink',
  'reportIssueHelp',
  'saved.reportSent',
  'enterNdc',
  'ndcFromBarcode',
  'ndcNotInBarcode',
  'ndcMissing',
  'drugNameHelp',
  'drugDetailsNote',
  'ndcSuggestionsLabel',
  'ndcCatalogFilled',
  'ndcCatalogFilledControlled',
  'controlledGateTitle',
  'controlledGateFederalLead',
  'controlledGateClinicLead',
  'controlledGateCatalogLead',
  'controlledGateHowToSave',
  'controlledGateChangeAndAdd',
  'controlledGateChangeAndSave',
  'controlledSubstanceServerRefusal',
] as const;

/**
 * COPY-028b §1 (approved unit lists, sample data, the same for every clinic): one list per product
 * group in picker order (P1c; owner 14:09 CT (2) and 15:33 CT (2)). The singular is what's stored.
 */
export const UNIT_LISTS = {
  non_controlled_drug: [
    { one: 'mg', many: 'mg' },
    { one: 'mL', many: 'mL' },
    { one: 'tablet', many: 'tablets' },
    { one: 'capsule', many: 'capsules' },
    { one: 'vial', many: 'vials' },
    { one: 'dose', many: 'doses' },
    { one: 'bottle', many: 'bottles' },
    { one: 'tube', many: 'tubes' },
    { one: 'chew', many: 'chews' },
    { one: 'bag', many: 'bags' },
    { one: 'syringe', many: 'syringes' },
  ],
  controlled_drug: [
    { one: 'mg', many: 'mg' },
    { one: 'mL', many: 'mL' },
    { one: 'tablet', many: 'tablets' },
    { one: 'capsule', many: 'capsules' },
    { one: 'patch', many: 'patches' },
  ],
  not_medication: [
    { one: 'box', many: 'boxes' },
    { one: 'pack', many: 'packs' },
    { one: 'kit', many: 'kits' },
    { one: 'roll', many: 'rolls' },
    { one: 'piece', many: 'pieces' },
    { one: 'pair', many: 'pairs' },
    { one: 'bottle', many: 'bottles' },
    { one: 'bag', many: 'bags' },
    { one: 'case', many: 'cases' },
  ],
  perishables: [
    { one: 'bag', many: 'bags' },
    { one: 'can', many: 'cans' },
    { one: 'pouch', many: 'pouches' },
    { one: 'case', many: 'cases' },
    { one: 'box', many: 'boxes' },
  ],
} as const;

/** U9 `unitCount(n, unit)`: a list unit takes its plural for any number but 1; a custom unit shows as typed. */
export function unitCount(n: number, unit: string): string {
  const u = unit.trim();
  const all = Object.values(UNIT_LISTS).flat() as readonly { one: string; many: string }[];
  const hit = all.find((x) => x.one === u);
  const shown = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(n);
  return `${shown} ${hit && n !== 1 ? hit.many : u}`;
}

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

/** COPY-021 `serverRefusal`. Named so the copy gap below can reuse it without new wording. */
const SERVER_REFUSAL = 'That didn’t go through, and nothing was changed. Try again.';

/**
 * COPY-027 Rev 3 rows marked "New, needs owner review" (§4; S3 isn't built yet). Paths into `P`.
 * In as worded; the owner may still change them.
 */
export const COPY_027_OWNER_REVIEW = [
  'settingsForClinic',
  'notificationsHelp',
  'accountDetailsHelpIm',
  'accountDetailsHelpStaff',
  'signOutOthersHelp',
  'signOutOthersConfirmLine',
  'noClinicDrugsLine',
] as const;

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
    home: 'Home',
    inventory: 'Inventory',
    locations: 'Locations', // COPY-028a L1
    users: 'Users and roles',
    settings: 'Clinic settings',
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
  serverRefusal: SERVER_REFUSAL,
  // PVS-032 (Session 4 Q2, BRIEF-032): plain not-found messages for a missing or removed item or location.
  itemNotFound: 'This item wasn’t found.',
  locationNotFound: 'This location wasn’t found.',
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
  // B1: fields that set a password. (COPY-023b §2 retires `password_too_long_to_store`: with
  // printable ASCII only it can't happen.)
  password_characters:
    'Use plain letters, numbers and symbols like ! or #, not emoji or letters like é',
  // B2: fields that check an existing password (sign-in Password, Current password).
  password_characters_check: 'Passwords don’t use emoji or letters like é. Check what you typed',
  confirm_mismatch: 'The passwords don’t match',
  password_same_as_temporary: 'Choose a password that’s different from your temporary one',

  // Change your password (COPY-023b A1–A19, LAYOUT-023b)
  changePassword: 'Change password', // A1
  currentPassword: 'Current password', // A3
  helpOwnPassword: 'Use 12 to 64 characters. It can’t be your current password.', // A5
  current_empty: 'Enter your current password', // A7
  current_wrong: 'That isn’t your current password. Check it and try again.', // A8
  current_too_many: 'Too many tries. Wait a few minutes, then try again.', // A9
  password_same_as_current: 'Choose a password that’s different from your current one', // A13
  passwordChangedOtherDevices: 'You’ve been signed out on your other devices.', // A19

  // PVS-027 Account settings (COPY-027 §2B).
  accountSettings: 'Account settings', // AS1
  yourDetails: 'Your details', // AS2
  accountDetailsHelpIm: 'Ask the Owner to change these.', // AS4
  accountDetailsHelpStaff: 'Ask your Inventory manager or the Owner to change these.', // AS5
  otherDevicesTitle: 'Other devices', // AS9
  signOutOthersHelp:
    'Signs you out everywhere except here. If someone else might know your password, change it instead.', // AS10
  signOutOthers: 'Sign out other devices', // AS11
  signOutOthersConfirmTitle: 'Sign out on all other devices?', // AS12
  signOutOthersConfirmLine:
    'You’ll stay signed in here. Everywhere else, you’ll need to sign in again.', // AS13
  signOutOthersConfirm: 'Sign out other devices', // AS14
  signingOut: 'Signing out…', // AS14

  // S1b
  s1bTitle: 'Choose your own password',
  s1bIntro: 'You signed in with a temporary password. Choose your own to continue.',
  signedInAs: (email: string) => `Signed in as ${email}`,
  saveAndContinue: 'Save and continue',
  passwordSavedBanner: 'Password saved',
  // T18 (R9): a session from before the newest temporary password can't finish the change.
  s1bStaleSession: 'For your security, sign in again with the temporary password you were given.',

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
    defaultFor: 'Default location for', // COPY-028a L5
    address: 'Address',
    inventoryManager: 'Inventory manager',
    lowStock: 'Low-stock notifications',
    expiring: 'Expiration notifications',
    manageIm: 'Manage Inventory manager',
  },
  noItemsTitle: 'No items yet',
  noItemsLine: 'Items will show here once they’re added.',
  noRowsMatch: 'No items match these filters',
  // COPY-023-024 Rev 2 G1–G4 (PVS-024). Stored values keep their names (BRIEF-024 G7: the
  // Engineer's call), so saved links keep working; only the labels change, plus the new group.
  productGroups: {
    not_medication: 'Supplies',
    perishables: 'Perishables',
    non_controlled_drug: 'Drug',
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
    opening_balance: 'Opening balance', // COPY-028b S34 ⚠ DRAFT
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
  // COPY-023-024 Rev 2 T1–T5, T20 (PVS-023)
  temporaryPasswordSection: 'Password',
  tempStatusValid: (when: string, until: string) =>
    `Still on a temporary password. Set ${when}. Works until ${until} (clinic time).`,
  tempStatusExpired: (when: string) =>
    `Temporary password expired. It was set ${when} and worked for 7 days (clinic time).`,
  tempStatusOwn: 'They’ve chosen their own password.',
  tempStatusDeactivated:
    'Reactivating this account sets a temporary password for their next sign-in.',
  setNewTemporaryPassword: 'Set a temporary password',
  accountStatus: 'Account status',
  deactivate: 'Deactivate',
  reactivate: 'Reactivate',
  deleteAccount: 'Delete account',
  hasRecords: 'This account has records, so it can be deactivated but not deleted.',
  countWillTurnOff: 'Count permission will turn off.',
  vetStartsNo: 'Veterinarian starts at No.',
  vetStartsYes: 'Veterinarian stays at Yes.',
  vetFixedYes: 'Veterinarian is always Yes for this role.',
  // T6–T10. T7 when the person is still on a temporary password, T8 when they chose their own.
  setTempTitle: (name: string) => `Set a temporary password for ${name}?`,
  setTempLine:
    'Their temporary password stops working now, and they’re signed out on every device. The new one works for 7 days. They’ll choose their own when they sign in.',
  setTempLineOwn:
    'Their own password stops working now, and they’re signed out on every device. The temporary one works for 7 days. They’ll choose a new one when they sign in.',
  setTempAudit: (you: string, name: string) =>
    `The account history will show ‘Temporary password set by ${you} for ${name}’. The password itself isn’t saved there.`,
  setTempButton: 'Set temporary password',
  deactivateTitle: (name: string) => `Deactivate ${name}?`,
  deactivateLine: 'They won’t be able to sign in. Their name stays on every record they made.',
  countTurnsOff: 'Count permission turns off.',
  reactivateTitle: (name: string) => `Reactivate ${name}?`,
  // T13, T15
  reactivateLine:
    'They’ll sign in with the temporary password below, then choose their own. It works for 7 days.',
  reactivateAudit: (you: string, name: string) =>
    `The account history will show ‘Reactivated’ and ‘Temporary password set by ${you} for ${name}’. The password itself isn’t saved there.`,
  deleteTitle: (name: string) => `Delete ${name}’s account?`,
  deleteLine:
    'This account never recorded anything, so it can be deleted. This can’t be undone. A line recording the deletion stays in the account history.',
  saved: {
    // COPY-028b S32, P4f (⚠ DRAFT)
    switchScheduled: (label: string, group: string, date: string) =>
      `Switch scheduled. ${label} moves to ${group} on ${date}.`,
    switchDone: (label: string, group: string) => `Switch done. ${label} is now in ${group}.`,
    switchCanceled: 'Scheduled switch canceled.',
    reportSent: 'Report sent. The item stays a Controlled drug until the list is updated.',
    appReportSent: 'Report sent.',
    accountAdded: (name: string) => `Account added for ${name}.`,
    accountSaved: (name: string) => `Changes saved for ${name}.`,
    // T11
    tempSet: (name: string) =>
      `Temporary password set for ${name}. They’ve been signed out on every device.`,
    // LAYOUT-014 §4.10 banners
    deactivated: (name: string) =>
      `${name} deactivated. Their account is now under Deactivated accounts.`,
    // T17
    reactivated: (name: string) =>
      `${name} reactivated. They can sign in with the temporary password you set.`,
    deleted: (name: string) => `${name}’s account deleted.`,
    clinicDetails: 'Clinic details saved.',
    drugAdded: (drug: string) => `${drug} added to the clinic controlled list.`,
    drugRemoved: (drug: string) => `${drug} removed from the clinic controlled list.`,
    clinicAdded: (clinic: string) =>
      `${clinic} added. To assign its Inventory manager, switch to it.`, // AC3
    notifications: 'Notifications saved.', // CS9
    imSaved: (clinic: string) => `Inventory manager saved for ${clinic}.`,
    // COPY-028a L12, R5
    locationAdded: (name: string) => `${name} added.`,
    locationRenamed: (oldName: string, newName: string) => `${oldName} renamed to ${newName}.`,
    locationDeleted: (name: string) => `${name} deleted.`,
    locationDeletedMoved: (name: string, n: number, newName: string) =>
      n === 1
        ? `${name} deleted. 1 item now uses ${newName} as its default location.`
        : `${name} deleted. ${n} items now use ${newName} as their default location.`,
    itemAdded: (label: string) => `${label} added.`,
    itemSaved: 'Changes saved.',
    itemDeleted: (label: string) => `${label} deleted.`,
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
  // T16
  reactivatedAs: (name: string, role: Role) =>
    `${name} reactivated as ${ROLE_LABELS[role]}. They can sign in with the temporary password you set.`,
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
    // T12
    temporary_password_set: (admin: string, person: string) =>
      `Temporary password set by ${admin} for ${person}`,
    // COPY-023b H1–H3: the person acts on their own account.
    password_changed: (person: string) => `Password changed by ${person}`,
    password_reset: (person: string) => `Password reset by ${person}`,
    temporary_password_replaced: (person: string) => `Temporary password replaced by ${person}`,
    // COPY-027 AS16.
    signed_out_other_devices: (person: string) => `Signed out on other devices by ${person}`,
    clinic_added: 'Clinic added',
    setting_changed: '',
    controlled_drug_added: 'Added to clinic controlled list',
    controlled_drug_removed: 'Removed from clinic controlled list',
    notification_toggled: 'Notification',
    // COPY-028a H1 to H4, H6
    location_added: 'Location added',
    location_renamed: 'Location renamed',
    location_deleted: 'Location deleted',
    item_deleted: (label: string) => `Item deleted · ${label}`,
    item_added: 'Item added',
    // COPY-028b S33, O8 (⚠ DRAFT). Who and when are the history columns; the reason is its own column.
    switch_scheduled: (from: string, to: string, date: string) =>
      `Group switch scheduled · ${from} → ${to} on ${date}`,
    switch_canceled: (from: string, to: string, date: string) =>
      `Scheduled group switch canceled · ${from} → ${to} on ${date}`,
    switch_done: (from: string, to: string) => `Group switched · ${from} → ${to}`,
    switch_scheduled_exempt: (from: string, to: string, date: string, entry: string) =>
      `Group switch scheduled as an exemption · ${from} → ${to} on ${date} · matched ${entry}`,
  } as Record<string, string | ((...names: string[]) => string)>,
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
    // Not a COPY-028a key: the retired Finished form keeps its label only so lines written before
    // PVS-028a still read as they were recorded (COPY-028a section 5).
    finished_form: 'Finished form',
    reorder_point: 'Reorder point',
    // COPY-028a H5
    item_name: 'Name',
    unit: 'Unit',
    product_group: 'Product group',
    item_warning_window: 'Expiration warning',
    manufacturer: 'Manufacturer',
    default_location: 'Default location',
    barcodes: 'Barcodes',
    ndc: 'NDC',
    strength: 'Strength',
    dosage_form: 'Dosage form',
  } as Record<string, string>,

  // PVS-028a: COPY-028a rev 3 (Locations, Add or edit item, the drug display name). Rows marked
  // "New, needs owner review" in the deck are built as worded; the owner may still change them.
  // Strings marked DRAFT are in DEA_DRAFT_PENDING_REVIEW above.
  // 1. Locations (L2 to L12)
  locationsTitle: 'Locations',
  addLocation: 'Add location',
  locationsHelp:
    'Where this clinic keeps stock. Changes here are saved in Settings history, on Clinic settings.',
  lotsCount: (n: number) => (n === 1 ? '1 lot' : `${n} lots`),
  itemsCount: (n: number) => (n === 1 ? '1 item' : `${n} items`),
  none: 'None',
  rename: 'Rename',
  delete: 'Delete',
  actionFor: (action: string, name: string) => `${action}: ${name}`,
  locationNameHelp: 'For example, Pharmacy shelf, Main fridge or Truck.',
  enterLocationName: 'Enter a location name',
  locationTaken: (name: string) => `There’s already a location called ${name}`,
  renameTitle: (name: string) => `Rename ${name}`,
  renameLine:
    'Stock and default locations follow the new name. Past controlled log lines keep the name they were recorded with.', // ⚠ DRAFT
  noLocationsTitle: 'No locations yet',
  noLocationsLine:
    'Add the places this clinic keeps stock, like a pharmacy shelf or a fridge. Every item needs one as its default.',
  // 1a. Delete a location (D1 to D11)
  cantDeleteTitle: (name: string) => `${name} can’t be deleted yet`,
  cantDeleteStock: (n: number) =>
    n === 1
      ? '1 lot is still on hand here. You can delete this location once nothing is on hand.'
      : `${n} lots are still on hand here. You can delete this location once nothing is on hand.`,
  cantDeleteLast: (n: number) =>
    n === 1
      ? 'It’s the default location for 1 item, and there’s no other location to move it to. Add another location first.'
      : `It’s the default location for ${n} items, and there’s no other location to move them to. Add another location first.`,
  deleteLocationTitle: (name: string) => `Delete ${name}?`,
  deleteLocationKeeps: (name: string) =>
    `Past records keep showing ${name}. It can’t be chosen for new stock. This can’t be undone.`,
  deleteLocationDefaults: (n: number) =>
    n === 1
      ? 'It’s the default location for this item:'
      : `It’s the default location for these ${n} items:`,
  andMore: (n: number) => `and ${n} more`,
  newDefaultLocation: 'New default location',
  chooseNewDefault: 'Choose a new default location',
  deleteLocation: 'Delete location',
  /** D11, DRAFT: the automatic reason written when a delete moves a controlled item's default. */
  reasonLocationDeleted: (name: string) => `Default location ${name} was deleted`,

  // 2. Add or edit item (E1 to E6, I1 to I17, R1 to R6)
  addItem: 'Add item',
  editItem: 'Edit item',
  backToItem: (label: string) => `Back to ${label}`,
  itemSection: 'Item',
  stockSection: 'Stock',
  barcodes: 'Barcodes',
  drugDetails: 'Drug details',
  optional: '(optional)',
  addLocationFirstTitle: 'Add a location first',
  addLocationFirstLine:
    'Every item needs a default location. Add one in Locations, then come back to add items.',
  goToLocations: 'Go to Locations',
  addItemNote: 'Saved items show in Inventory with 0 on hand until stock is received.',
  auditNoteItem: 'This change is saved in the item’s change history.',
  itemNameHelp: 'As it reads on the package, for example Exam gloves M or Prescription renal diet.',
  drugNameHelp:
    'The drug name only, for example Gabapentin or Carprofen. Enter strength and dosage form below.', // ⚠ DRAFT
  manufacturer: 'Manufacturer',
  manufacturerHelp:
    'Who makes it, as on the label, for example Zoetis. Required for drugs. It shows next to the name in lists.',
  enterManufacturer: 'Enter the manufacturer',
  manufacturerMissing: 'This item has no manufacturer yet. Add one to save any changes.',
  unitHelp: 'How you count it. Pick one from the list, or choose Other unit to type your own.', // COPY-028b P1u
  enterUnit: 'Enter a unit',
  // COPY-023-024 G5 to G9 (G8 as in COPY-027 S3); G7 and G8 are DEA drafts.
  productGroupHint: {
    supplies: 'Gloves, gauze, suture kits and other non-drug items that don’t spoil',
    perishables: 'Food, including prescription diets, and other non-drug items that spoil',
    drug: 'Medications that aren’t controlled, including vaccines and insulin', // ⚠ DRAFT
    controlled_drug:
      'Controlled substances on the federal DEA list or this clinic’s controlled list', // ⚠ DRAFT
  },
  chooseProductGroup: 'Choose a product group',
  unitsPerContainerHelp:
    'How many units are in one container, for example 100 for a bottle of 100 tablets.', // ⚠ DRAFT
  enterUnitsPerContainer: 'Enter a whole number, 1 or more',
  duplicateName: (label: string, maker: string, n: number) =>
    n === 1
      ? `There’s already an item named ${label} (${maker}). Check it isn’t the same product before you save.`
      : `${n} items are already named ${label} (${maker}). Check this isn’t one of them before you save.`,
  duplicateNameNoMaker: (label: string, n: number) =>
    n === 1
      ? `There’s already an item named ${label}. You can still save. Give each one a manufacturer to tell them apart.`
      : `${n} items are already named ${label}. You can still save. Give each one a manufacturer to tell them apart.`,
  defaultLocation: 'Default location',
  defaultLocationHelp: 'Where it’s usually kept. Each lot can still be stored somewhere else.',
  chooseDefaultLocation: 'Choose a default location',
  reorderPointHelp:
    'It shows as Below reorder point when on hand drops under this number. Use 0 to never flag it.',
  enterReorderPoint: 'Enter a whole number, 0 or more',
  windowHelpItem: (days: number) =>
    `Leave blank to use the clinic default, ${days === 1 ? '1 day' : `${days} days`}.`,
  barcodesHelp: (unit: string) =>
    `Type or scan each barcode. Each one means one ${unit.trim() || 'unit'} and can belong to only one item.`,
  barcodeLabel: (n: number) => `Barcode ${n}`,
  addBarcode: 'Add barcode',
  removeBarcode: (n: number) => `Remove barcode ${n}`,
  barcodeTaken: (label: string, maker: string | null | undefined) =>
    `This barcode already belongs to ${itemInSentence(label, maker)}`,
  drugDetailsHelp: 'NDC, strength, and dosage form are required for every drug.', // ⚠ DRAFT
  drugDetailsNote:
    'Together with the name, strength and dosage form make up how the drug is shown in lists and records.', // ⚠ DRAFT
  drugDetailsControlledNote:
    'Together with the name, strength and dosage form make up how the drug is shown in lists and records.', // ⚠ DRAFT
  ndc: 'NDC', // ⚠ DRAFT
  ndcHelp:
    'Type an NDC to search and fill drug details, or enter 4-4-2, 5-3-2, or 5-4-1 with dashes.', // ⚠ DRAFT
  ndcShape: 'Enter the 10-digit NDC as printed, for example 12345-678-90', // COPY-028b P7b ⚠ DRAFT
  ndcSuggestionsLabel: 'Matching NDC products', // ⚠ DRAFT
  ndcCatalogMeta: (
    ndc: string,
    manufacturer: string,
    count?: number | null,
    unit?: string | null,
  ) =>
    count && unit
      ? `NDC ${ndc} · ${manufacturer} · ${count} ${unit} per container`
      : `NDC ${ndc} · ${manufacturer}`,
  ndcSuggestionLine: (label: string, manufacturer: string, ndc: string) =>
    `${label} · ${manufacturer} · NDC ${ndc}`,
  ndcCatalogFilled: (ndc: string) =>
    `Filled drug details from NDC ${ndc}. Check they match the package.`, // ⚠ DRAFT
  ndcCatalogFilledControlled: (ndc: string, schedule: string) =>
    `Filled drug details from NDC ${ndc} and changed product group to Controlled drug (Schedule ${schedule}).`, // ⚠ DRAFT
  strength: 'Strength', // ⚠ DRAFT
  strengthHelp: 'For example, 75 mg or 10 mg/mL.',
  enterStrength: 'Enter the strength',
  dosageForm: 'Dosage form', // ⚠ DRAFT
  dosageFormHelp: 'For example, tablet, capsule, injectable solution or oral suspension.',
  enterDosageForm: 'Enter the dosage form',
  reasonTitle: 'Reason for this change', // ⚠ DRAFT
  reasonHelpControlled:
    'Required because this changes a controlled item. It’s saved in the item’s change history and can’t be edited.', // ⚠ DRAFT
  deleteItem: 'Delete item',
  deleteItemOk: 'This item has never had stock or records, so it can be deleted.',
  deleteItemNo: 'This item has had stock or records, so it can’t be deleted.',
  deleteItemTitle: (label: string) => `Delete ${label}?`,
  // 2g. Item detail, pickers (V1 to V3). The label pattern is in itemLabel.ts.
  itemLabel, // ⚠ DRAFT (COPY-028a section 0)
  itemWithMaker,
  chooseItem: 'Choose an item',
  searchItems: 'Search items',
  itemSearchPlaceholder: 'Search',

  // PVS-028a addendum: COPY-028b (APPROVED 2026-10-19 13:29 CT; P section 16:17 CT). Rows marked
  // "New, needs owner review" are built as worded. Every class-switch, federal-list and NDC line is
  // ⚠ DRAFT — pending professional review and is in DEA_DRAFT_PENDING_REVIEW. S22-ex and S22b-ex
  // are retired (CHANGELOG 16:18 CT) and not added. Schedule-by-formulation is on hold.
  // 2a. Add item, step 1 and 2 (T2, T4, T7 to T10)
  stepOf: (n: number, total: number) => `Step ${n} of ${total}`,
  chooseGroupHelp:
    'Choose what kind of item this is. The next step shows only the fields it needs.',
  continue: 'Continue',
  stepGroupLine: (group: string) => `Product group: ${group}`,
  changeGroup: 'Change group',
  groupChangedAdd: (group: string) =>
    `Fields that ${group} items don’t use were cleared. Everything else you typed is kept.`,
  // 2b. Unit field (U3 to U9; P1 "Other unit", owner 15:31 CT)
  unitOther: 'Other unit',
  customUnit: 'Unit name',
  customUnitHelp: 'Type the unit you count by, for example bundle. It’s saved for this item only.',
  customUnitTooLong: 'Use 20 characters or fewer',
  /** U8: Future (INV-4). Reserved, not shown in this ticket. */
  unitPrefilled: 'Filled in from the barcode. You can change it.',
  /** §1 lists, in picker order (P1c; 15:33 CT (2)). The singular is stored; "mL" and "mg" never change. */
  unitLists: UNIT_LISTS,
  unitCount,
  dateShape: 'Enter the date as MM/DD/YYYY',
  // 2c. Class switch (S1 to S10)
  leaveControlledBlocked:
    'This item has controlled records, so it can’t leave Controlled drug right away. Schedule a switch instead.',
  scheduleSwitch: 'Schedule a switch',
  scheduleSwitchTitle: 'Schedule a group switch',
  switchTo: 'Switch to',
  switchDate: 'Date it takes effect',
  switchDateHelp:
    'Type it as MM/DD/YYYY or pick it on the calendar. A later date starts at 12:00 AM clinic time; today starts right away.', // P3a
  enterSwitchDate: 'Enter a date',
  switchDatePast: 'Choose today or a later date',
  reasonHelpSwitch:
    'Required. It’s saved in the item’s change history when you schedule the switch and can’t be edited.',
  // P3b to P3e
  switchDateToday: 'Today',
  chooseSwitchDate: 'Choose the date it takes effect',
  chooseSwitchDateSelected: (date: string) => `Choose the date it takes effect, selected ${date}`,
  switchDateNotReal: 'That date doesn’t exist. Check the month and day.',
  // Federal list result (S21 to S24, S22c to S22h-list)
  federalCheckTitle: 'Federal list check',
  federalOnName: (label: string) =>
    `${label} is on the federal list built into PVS, so it stays a Controlled drug.`,
  federalOnNdc:
    'This item’s NDC is on the federal list built into PVS, so it stays a Controlled drug.',
  federalMatchRow: (entry: string, schedule: string) => `Matches ${entry}, Schedule ${schedule}.`,
  federalListOneName: (label: string) =>
    `${label} is a regulated chemical on the federal list built into PVS, not a scheduled drug.`,
  federalListOneNdc:
    'This item’s NDC is a regulated chemical on the federal list built into PVS, not a scheduled drug.',
  federalMatchListOne: (entry: string) => `Matches ${entry} (List I, not a scheduled drug).`,
  federalMatchCheck:
    'This match can depend on strength, form or other ingredients. Check the package label before you continue.',
  federalMatchInferred:
    'Schedule II is inferred, not named on the federal list. Confirm this schedule before you continue.',
  federalMatchMulti: (entry: string, a: string, b: string) =>
    `Matches ${entry}, Schedule ${a} or ${b}, depending on the product.`,
  /** S22h-list: 3 or more schedules, lowest first, ", " then " or " before the last, no serial comma. */
  federalMatchMultiList: (entry: string, schedules: readonly string[]) =>
    `Matches ${entry}, Schedule ${schedules.slice(0, -1).join(', ')} or ${schedules[schedules.length - 1] ?? ''}, depending on the product.`,
  federalOff: (label: string) =>
    `${label} isn’t on the federal list built into PVS, so it’s treated as decided by your state.`,
  federalOffAdvice: 'Check your state’s rules first.',
  federalListNote:
    'This list comes with PVS and changes only with a new version. It isn’t a live check of the DEA’s list.',
  federalUnavailable:
    'The federal list couldn’t be checked, so this item can’t leave Controlled drug right now. Try again later.',
  // P4 to P4g: the block banner, the DEA link, Report an issue
  federalBlockTitle: 'This drug stays a Controlled drug',
  federalBlockLine:
    'This drug is on the federal controlled substance list, so it stays a Controlled drug.',
  federalDeaLink: 'See DEA’s controlled substance list',
  opensNewTab: '(opens in a new tab)',
  reportIssue: 'Report an issue',
  reportIssueTitle: 'Tell PVS what looks wrong',
  reportIssueDetails: 'What looks wrong?',
  reportIssueHelp: 'For example, it isn’t a controlled substance, or the schedule shown is wrong.',
  reportIssueIncludes: 'Your report includes this item, its NDC and the matched list row.',
  enterReportDetails: 'Describe what looks wrong',
  sendReport: 'Send report',
  reportSendFailed: 'Couldn’t send your report. Your text is still here. Try again later.',
  appReportHelp: 'Tell us what went wrong or what looks off on this page.',
  appReportIncludes: (page: string, clinic: string, roleLabel: string) =>
    `Your report includes this screen (${page}), your clinic (${clinic}), and your role (${roleLabel}).`,
  reportHelp: 'For example, it isn’t a controlled substance, or the schedule shown is wrong.',
  reportIncludes: 'Your report includes this item, its NDC and the matched list row.',
  reportDetailsLabel: 'What looks wrong?',
  enterAppReportDetails: 'Describe the issue before sending.',
  // PVS-033 (BRIEF-033): Something's wrong and the unified form.
  somethingWrong: "Something's wrong",
  reportPrivacyReminder: 'Please do not include pet-owner or patient names.',
  // PVS-033C: replaces the thumbs rating at the bottom of desktop page content.
  reportPageIssue: 'Report an issue with this page',
  deaSchedulesLink: 'See DEA’s controlled substance list',
  // PVS-028b B5: Controlled-substance gate on Add/Edit item (⚠ DRAFT)
  controlledGateTitle: 'This is a controlled substance',
  controlledGateFederalLead: (
    label: string,
    entry: string,
    scheduleText: string,
    groupName: string,
  ) =>
    `${label} matches ${entry} (Schedule ${scheduleText.replace(/^Schedule\s+/i, '')}) on the federal controlled substance list. Controlled substances cannot be saved as ${groupName}.`,
  controlledGateClinicLead: (
    label: string,
    drugName: string,
    schedule: string,
    groupName: string,
  ) =>
    `${label} matches ${drugName} (Schedule ${schedule}) on this clinic’s controlled drug list. Controlled substances cannot be saved as ${groupName}.`,
  controlledGateCatalogLead: (label: string, ndc: string, schedule: string, groupName: string) =>
    `NDC ${ndc} (${label}) is a Schedule ${schedule} controlled substance. Controlled substances cannot be saved as ${groupName}.`,
  controlledGateHowToSave:
    'To save this item, change its product group to Controlled drug and confirm its schedule and units per container below, or cancel to go back.',
  controlledGateSubmitAdd: 'Change to Controlled drug and add item',
  controlledGateSubmitEdit: 'Change to Controlled drug and save',
  controlledGateSwitchAndAdd: 'Change to Controlled drug and add item',
  controlledGateSwitchAndSave: 'Change to Controlled drug and save',
  controlledGateChangeAndAdd: 'Change to Controlled drug and add item',
  controlledGateChangeAndSave: 'Change to Controlled drug and save',
  controlledGateReportPrompt: 'Does this look wrong? Report an issue and we’ll check this product.',
  controlledSubstanceRefused:
    'This item matches a controlled substance and must be saved as a Controlled drug.',
  controlledSubstanceServerRefusal:
    'This item matches a controlled substance and must be saved as a Controlled drug.',
  controlledGateServerRefusal:
    'This item matches a controlled substance and must be saved as a Controlled drug.',
  // Limited exemption override (O1 to O7)
  exemptionAvailable:
    'This item’s NDC is on DEA’s exempt products list. You can schedule a switch out of Controlled drug, with a reason.',
  exemptionNotListed:
    'Some products like this are exempt, but this item’s NDC isn’t on DEA’s exempt products list, so it stays a Controlled drug.',
  exemptionReason: 'Reason for the exemption',
  exemptionReasonHelp:
    'Say why this product is exempt, for example its listing on DEA’s exempt products list.',
  enterExemptionReason: 'Enter the reason for the exemption',
  exemptionLine: (reason: string, name: string, date: string, entry: string) =>
    `Exempt from the Controlled log: ${reason}. Set by ${name} on ${date}, matched ${entry}.`,
  // Confirm 1 (S11, S12; S13 is the switch-out warning's title) and the warning list (P2a)
  switchIntoTitle: (label: string) => `Switch ${label} to Controlled drug?`,
  switchInto: {
    when: (date: string) => `On ${date}, at 12:00 AM clinic time, it moves to Controlled drug.`,
    whenNow: 'It moves to Controlled drug as soon as you confirm.',
    log: 'Its controlled log starts with one opening line per lot, for what’s on hand at that time.',
    access:
      'Staff members and Technicians without controlled permissions can no longer receive, dispense or count it.',
    reason: 'Every later change to it needs a reason.',
    kept: 'Its controlled records are kept at least 2 years and can’t be deleted.',
    leave:
      'To leave Controlled drug later, it needs a scheduled switch, and only if it isn’t on the federal list.',
  },
  switchOutTitle: (label: string) => `Switch ${label} out of Controlled drug?`,
  /** S14. Out confirm 1 is retired (owner 15:33 CT (3)); accessDrug, accessOther and reason follow S18. */
  switchOut: {
    when: (date: string, group: string) =>
      `On ${date}, at 12:00 AM clinic time, it moves to ${group}.`,
    whenNow: (group: string) => `It moves to ${group} as soon as you confirm.`,
    kept: 'Its controlled log lines, counts and history stay in the Controlled log and exports. Nothing is deleted.',
    log: 'New stock changes for it won’t go into the controlled log.',
    accessDrug:
      'Technicians without controlled permissions can then receive, dispense and count it.',
    accessOther: 'Every role can then receive, dispense and count it.',
    reason: 'Changes to it no longer need a reason.',
    exemption: (entry: string) => `It leaves as an exemption from ${entry}.`,
    exemptionLogged:
      'Your name, the date, your reason and that list row are saved in its change history.',
  },
  switchOutWarn: {
    date: 'You’ll choose the date next. Today or a later date works.',
    log: 'From that date, new stock changes for it won’t go into the Controlled log.',
    kept: 'Its past Controlled log lines, counts and history stay in the Controlled log and exports.',
    check:
      'First, PVS checks it against the federal list. If it’s on the list, it stays a Controlled drug.',
  },
  // Confirm 2 (S16 to S19, O6)
  switchConfirmTitle: 'Confirm the switch',
  switchIntoConfirm: (label: string, date: string) =>
    `${label} moves to Controlled drug on ${date}. You can cancel the switch before then.`,
  switchIntoConfirmNow: (label: string) =>
    `${label} moves to Controlled drug now. Its opening log lines are written right away.`,
  switchOutConfirm: (label: string, group: string, date: string) =>
    `${label} leaves Controlled drug and moves to ${group} on ${date}. You can cancel the switch before then.`,
  switchOutConfirmNow: (label: string, group: string) =>
    `${label} leaves Controlled drug and moves to ${group} now. This can’t be canceled once you confirm.`,
  switchOutConfirmExempt: (label: string, group: string, date: string) =>
    `${label} leaves Controlled drug as an exemption and moves to ${group} on ${date}. You can cancel before then.`,
  switchOutConfirmExemptNow: (label: string, group: string) =>
    `${label} leaves Controlled drug as an exemption and moves to ${group} now. This can’t be canceled once you confirm.`,
  scheduleSwitchConfirm: 'Schedule switch',
  switchNowConfirm: 'Switch now',
  // Pending switch and cancel (S20, S25 to S31)
  pendingSwitchTitle: 'Group switch scheduled',
  pendingSwitchLine: (group: string, date: string, name: string, when: string) =>
    `Moves to ${group} on ${date}, at 12:00 AM clinic time. Scheduled by ${name} on ${when}.`,
  pendingSwitchReason: (reason: string) => `Reason: ${reason}`,
  pendingSwitchNoCancel: 'Only the Inventory manager or Owner can cancel it.',
  cancelSwitch: 'Cancel switch',
  cancelSwitchTitle: 'Cancel the scheduled switch?',
  cancelSwitchLine: (label: string, group: string) =>
    `${label} stays in ${group}. The cancel is saved in the item’s change history.`,
  keepSwitch: 'Keep switch',
  pendingSwitchEditNote: (group: string, date: string) =>
    `A switch to ${group} is scheduled for ${date}. To change the group, cancel that switch first.`,
  // Reminder banner (S27 to S29, S35)
  switchReminder: (label: string, group: string, n: number, date: string) =>
    n === 1
      ? `1 day until ${label} moves to ${group}, on ${date}.`
      : `${n} days until ${label} moves to ${group}, on ${date}.`,
  /** S28: Reserved, not shown (owner Q7: no reminder on the day). */
  switchReminderToday: (label: string, group: string) =>
    `${label} moved to ${group} today, at 12:00 AM clinic time.`,
  switchRemindersMore: (n: number) =>
    n === 1 ? 'and 1 more scheduled switch' : `and ${n} more scheduled switches`,
  reviewSwitch: 'Review switch',
  dismissReminder: 'Dismiss reminder',
  // 2d. Expiration date (E1 to E6): receiving is INV-6, so nothing shows these yet.
  expirationDate: 'Expiration date',
  expirationDateHelp:
    'As printed on the package. Type it as MM/DD/YYYY. If only a month is printed, use its last day.',
  enterExpirationDate: 'Enter the expiration date',
  expirationPast: 'This date has passed. The lot will show as Expired.',
  noExpirationDate: 'No expiration date',
  // P5 to P5o: NDC required, NDC from a barcode, the dash-format picker
  enterNdc: 'Enter the NDC. It’s required for drugs.',
  ndcFromBarcode: 'NDC filled in from the barcode. Check it matches the package.',
  ndcNotInBarcode: 'This barcode has no NDC. Type it in from the package.',
  ndcMissing: 'This item has no NDC yet. Add one to save any changes.',
  ndcFormatLegend: 'NDC format on the package',
  ndcFormatHelp: 'A 10-digit NDC can be split 3 ways. Pick the one printed on the package.',
  chooseNdcFormat: 'Pick the NDC format shown on the package',
  ndcFormatOption: (ndc: string, pattern: string) => `${ndc}, ${pattern} format`,
  ndcBarcodeUnreadable:
    'Couldn’t read this barcode. Scan it again, or type the NDC from the package.',
  ndcUndoFill: 'Undo',
  ndcScannedDiffers: (ndc: string) => `This barcode has NDC ${ndc}, which isn’t the one entered.`,
  useScannedNdc: 'Use scanned NDC',
  barcodeNdcRead: (ndc: string) => `NDC ${ndc} read from this barcode.`,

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
    'Drugs this clinic treats as controlled substances, in addition to the federal DEA list. A reason is required for each change.', // COPY-027 C1 ⚠
  addDrug: 'Add drug',
  removeFromList: 'Remove from list',
  removeEntries: 'Removed drugs',
  noClinicDrugsTitle: 'No drugs added by this clinic',
  noClinicDrugsLine:
    'Add a drug here if this clinic treats it as a controlled substance but the federal DEA list doesn’t.', // COPY-027 S2 ⚠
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

  // PVS-027 Clinic settings takes over S7 Clinics (COPY-027 §2A, §2C).
  settingsForClinic: (clinic: string, canSwitch: boolean) =>
    canSwitch
      ? `Settings for ${clinic}. To change another clinic, switch to it first.`
      : `Settings for ${clinic}.`, // CS2
  notificationsTitle: 'Notifications', // CS4
  notificationsHelp:
    'These go to the Inventory manager, or to you if there isn’t one. They start sending in a later release.', // CS5
  saveNotifications: 'Save notifications', // CS8
  addClinicOnComputer: 'To add a clinic, use the program on a computer.', // AC4

  // S7 Clinics (the page is gone; its dialogs and labels moved)
  addClinic: 'Add clinic',
  noImBadge: 'No Inventory manager: Owner covers',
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

  // PVS-028d Scan or type / receive-after-ID (BRIEF-028d §5; owner 2026-11-05 20:05 CT).
  scanOrTypeTitle: 'Scan or type',
  scanOrTypeHelp: 'Scan a barcode or type the product name.',
  scanOrTypePlaceholder: 'Product name',
  scanBarcodePlaceholder: 'Barcode or NDC',
  scanCameraPermission: 'Camera access is off. Type a name or enter a barcode instead.',
  scanNoMatches: 'No items match that name.',
  scanPickListTitle: 'Choose an item',
  scanExactOpened: 'Opened the matching item.',
  addToInventory: 'Add to inventory',
  viewDetails: 'View details',
  receiveQuantity: 'Quantity',
  receiveLocation: 'Storage location',
  receiveLot: 'Lot',
  receiveExpiration: 'Expiration date',
  receiveLotPrefillHelp: 'Filled from the barcode. Check it matches the bottle.',
  receiveExpirationPrefillHelp: 'Filled from the barcode. Check it matches the bottle.',
  receiveSave: 'Mark received',
  receiveSaved: 'Received.',
  labelPhoto: 'Label photo',
  // BRIEF-028d addendum §2–3 (owner 2026-11-06 10:31 CT): phone and desktop differ.
  labelPhotoHelpPhone:
    "Take a photo of the label so lot and expiration are visible. We'll fill what we can; check it matches the bottle.",
  labelPhotoHelpDesktop: 'Optional. Saved with this receipt.',
  labelPhotoAddPhone: 'Take photo',
  labelPhotoAddDesktop: 'Upload photo',
  labelPhotoRemove: 'Remove photo',
  // BRIEF-028d addendum "Wording fix (2026-11-12)" (owner approved 2026-11-12 11:03 CT). Phone only.
  labelPhotoCameraPermission: 'Camera access is off. You can still type the label details.',
  labelPhotoFilledHelp: 'Filled from the photo. Check it against the label.',
  unknownBarcodeTitle: 'This barcode isn’t in your inventory',
  unknownBarcodeLead:
    'Create a new item while receiving, or link this barcode to an item you already have.',
  createItemAndReceive: 'Create item and receive',
  linkBarcodeToExisting: 'Link this barcode to an existing item',
  linkBarcodeSearchHelp: 'Search by product name, then attach this barcode.',
  linkBarcodeAttached: 'Barcode linked. Add the stock next.',
  drugFactsConfirmTitle: 'Confirm drug details',
  drugFactsConfirmLead: 'Check these details before you continue.',
  drugFactsConfirmContinue: 'Looks right — continue',
  drugFactsTypeByHand: 'Type details by hand',
  drugFactsCatalogUnavailable:
    'Catalog lookup isn’t available. Type the details by hand. Your clinic list still works on this device.',
  sampleBarcodesTitle: 'Sample barcodes',
  sampleBarcodesHelp: 'For demos. Same samples on phone and computer.',
  enterQuantity: 'Enter the quantity.',
  enterLocation: 'Choose a storage location.',
  enterLot: 'Enter the lot.',
  enterExpiration: 'Enter the expiration date.',
  serialNotUsed: 'Serials from GS1 are ignored in Phase 2.',

  // PVS-034: Adjust count (approved ticket copy only).
  adjustCount: 'Adjust count',
  adjustLot: 'Lot',
  adjustLocation: 'Location',
  adjustNewCount: 'New count',
  adjustChangeBy: 'Change by',
  adjustReason: 'Reason',
  adjustNote: 'Note (optional)',
  adjustSave: 'Save adjustment',
  adjustBy: 'Adjust by',
  adjustEnterNewCount: 'Enter a new count.',
  adjustEnterChangeBy: 'Enter an amount to change by.',
  adjustChooseReason: 'Choose a reason.',
  adjustZeroChange: 'Enter a change other than zero.',
  adjustBelowZero: 'That would bring the count below zero.',
  adjustLocationGone: "This lot's location no longer exists. Move the lot first.",
  adjustFailed: "Something went wrong. Your count didn't change.",
  adjustSaved: 'Count updated.',

  // PVS-035 usage graphs. Copy from BRIEF-035, LAYOUT-035, and Chief of Staff answers.
  // Strings marked TODO were not in the brief or layout.
  homeTitle: 'Home',
  usageHeading: 'Usage',
  usageRangeLabel: 'Date range',
  usageRangeOption: {
    '30d': '30 days',
    '90d': '90 days',
    '12m': '12 months',
    custom: 'Custom',
  },
  usageLinesLabel: 'Lines',
  usageDispensed: 'Dispensed',
  usageWasted: 'Wasted',
  usageDispensedOff: 'Dispensed (off)',
  usageWastedOff: 'Wasted (off)',
  usageLegend: 'Legend',
  usageChartHelp:
    'Use the Left and Right arrow keys to move between periods. Home and End go to the first and last period.',
  usageChartName: (name: string) => `Usage graph for ${name}`,
  usageAmountAxis: (unit: string) => `Amount (${unit})`,
  usageShowTable: 'Show data table',
  usageHideTable: 'Hide data table',
  usageTableCaption: (name: string, from: string, to: string) =>
    `Usage for ${name}, ${from} to ${to}`,
  usagePeriodCol: 'Period',
  usageDownload: 'Download CSV',
  usageDownloadUsage: 'Download CSV for usage',
  usageDownloadTop: 'Download CSV for top dispensed items',
  usageDownloadScreen: "Download what's on screen",
  usageDownloadScreenHelp: 'The periods and lines shown in the graph',
  usageDownloadEntries: 'Download every entry in this range',
  usageDownloadEntriesHelp: 'One row for each dispense and waste entry',
  usageDownloadNeedLine: "Turn on a line to download what's on screen.",
  usageDownloadNoEntries: 'No entries in this date range.',
  usagePreparingCsv: 'Preparing CSV…',
  usagePreparingCsvAnnounce: 'Preparing CSV',
  usageCsvStarted: 'CSV download started.',
  usageCsvFailed: "The CSV couldn't be downloaded. Open Download CSV and try again.",
  usagePrefFailed: "Your line choice couldn't be saved. Try again.",
  usageBothOff: 'Both lines are off. Turn one on to see usage.',
  usageLittleHistory: 'Not much history yet',
  usageNeverTitle: 'No dispensed or wasted amounts recorded for this item.',
  usageNeverLine: 'Usage appears here after an adjustment with the reason dispensed or waste.',
  usageRangeEmpty: (from: string, to: string) =>
    `No dispensed or wasted amounts from ${from} to ${to}. Try a longer date range.`,
  usageLoadingAnnounce: 'Loading usage',
  usageTopHeading: 'Top dispensed items',
  usageTopPeriod: (from: string, to: string) =>
    `Last 30 days: ${from} to ${to}. Ranked by amount dispensed. All locations.`,
  usageTopUnit: 'Unit',
  usageTopEmpty: 'Nothing dispensed in the last 30 days',
  usageTopScreenHelp: (unit: string) => `The list shown for ${unit}`,
  usageTopEntriesHelp: 'One row for each dispense entry for these items',
  usageRankHidden: (n: number) => `Rank ${n}`,
  usageRangeTooLong: 'Choose a range of 24 months or less.',
  usagePartialPeriod: '(partial period)',
  usageInProgress: '(in progress)',

  // PVS-036 Dispense. Copy from LAYOUT-036 section 4, the brief, and Chief of Staff answers.
  // Strings marked TODO were not in those sources.
  dispense: 'Dispense',
  dispenseSearchHelp: 'Search by name, barcode or NDC.',
  dispenseSearchPlaceholder: 'Name, barcode or NDC',
  dispenseItemsFound: (n: number) => (n === 1 ? '1 item found' : `${n} items found`),
  dispenseShowing: (n: number) => `Showing 8 of ${n} items. Type more to narrow the results.`,
  dispenseNoResults: (query: string) =>
    `No items you can dispense match "${query}". Check the name, barcode or NDC and try again.`,
  dispenseChangeItem: 'Change item',
  dispenseChooseLot: 'Choose a lot.',
  dispenseLotPlaceholder: 'Choose a lot',
  dispenseLotOption: (
    lot: string,
    location: string,
    expires: string | null,
    onHand: string,
    expired: boolean,
  ) =>
    `${lot} / ${location}${expires ? ` · Expires ${expires}` : ''} · ${onHand}${expired ? ' · Expired' : ''}`,
  dispenseLocationAfterLot: 'Shown after you choose a lot',
  dispenseLocationFollows: 'The location follows the lot.',
  dispenseExpiredTitle: 'This lot is expired. You can still dispense from it.',
  dispenseExpiredBody: (lot: string, date: string) => `Lot ${lot} expiration: ${date}.`,
  dispenseQuantity: 'Quantity dispensed',
  dispenseQuantityHelp: 'Enter a whole number.',
  dispenseQuantityHelpOnHand: (onHand: string) => `Enter a whole number. On-hand count: ${onHand}.`,
  dispenseNoteHint: "Don't include client or patient names.",
  dispenseSave: 'Save dispense',
  dispenseSaved: (amount: string, item: string, lot: string, location: string, remaining: string) =>
    `Saved. Dispensed ${amount} of ${item} from lot ${lot} in ${location}. On-hand count: ${remaining}.`,
  dispenseSavedHelp: 'To fix a mistake, use Adjust count with the reason Count correction.',
  dispenseDone: 'Done',
  dispenseEnterQuantity: 'Enter the quantity dispensed.',
  dispenseWholeNumber: 'Enter a whole number greater than zero.',
  dispenseOverOnHand: (onHand: number, unit: string) =>
    unit
      ? `That would bring the count below zero. This lot has ${unitCount(onHand, unit)}. Enter a smaller quantity or choose another lot.`
      : 'That would bring the count below zero.',
  dispenseNoStock: 'This item has no lots with stock. Choose another item.',
  dispenseNoStockDetail: 'This item has no lots with stock.',
  dispenseNoStockRow: 'No stock to dispense',
  dispenseNotAllowed: "You can't dispense this item. Nothing was saved.",
  dispenseFailed:
    "The dispense couldn't be saved. Check the item's count history before you try again.",
} as const;

export type PasswordMessageKey =
  | 'password_empty'
  | 'confirm_empty'
  | 'password_too_short'
  | 'password_too_long'
  | 'confirm_mismatch'
  | 'password_same_as_temporary'
  | 'password_characters'
  | 'password_characters_check'
  | 'password_same_as_current'
  | 'current_empty'
  | 'current_wrong'
  | 'current_too_many';
