// Initial public availability configuration.
// These will eventually come from the personnel and activity APIs.
const PERSONNEL_CODE = 'CGXP001';
const ACTIVITY_TYPE = 'audit';
const DISPLAY_MONTHS = 3;

const STATUS_CYCLE = [
    'undefined',
    'available',
    'partial',
    'unavailable'
];

const EDITOR_STATE_STORAGE_KEY =
    'coregxp_availability_editor_state';

const availabilityGrid = document.getElementById('availabilityGrid');
const previousButton = document.getElementById('previousMonth');
const nextButton = document.getElementById('nextMonth');
const extendAvailabilityButton = document.getElementById('extendAvailability');

const signOutButton = document.getElementById('signOutButton');

const cancelChangesButton = document.getElementById('cancelChanges');
const saveChangesButton = document.getElementById('saveChanges');

const availabilityStatus = document.getElementById('availabilityStatus');

const authenticationRequired =
    document.getElementById(
        'authenticationRequired'
    );

const availabilityAdmin =
    document.getElementById(
        'availabilityAdmin'
    );

function showAuthenticationRequired() {
    authenticationRequired.hidden = false;
    availabilityAdmin.hidden = true;
}


function showAvailabilityAdmin() {
    authenticationRequired.hidden = true;
    availabilityAdmin.hidden = false;
}

function clearAvailabilityStatus() {
    if (availabilityStatusTimer) {
        clearTimeout(
            availabilityStatusTimer
        );

        availabilityStatusTimer = null;
    }

    availabilityStatus.textContent = '';

    availabilityStatus.className =
        'availability-status';

    availabilityStatus.hidden =
        true;
}

function showAvailabilityStatus(
    message,
    type = 'info'
) {
    if (availabilityStatusTimer) {
        clearTimeout(
            availabilityStatusTimer
        );

        availabilityStatusTimer = null;
    }

    availabilityStatus.textContent =
        message;

    availabilityStatus.className =
        `availability-status is-${type}`;

    availabilityStatus.hidden =
        false;

    if (type === 'success') {
        availabilityStatusTimer =
            setTimeout(
                clearAvailabilityStatus,
                1000
            );
    }
}

async function checkAdminSession() {
    try {
        const response =
            await fetch(
                '/api/admin/session',
                {
                    method: 'GET',
                    credentials: 'same-origin'
                }
            );

        if (!response.ok) {
            showAuthenticationRequired();
            return false;
        }

        const session =
            await response.json();

        if (!session.authenticated) {
            showAuthenticationRequired();
            return false;
        }

        showAvailabilityAdmin();

        return true;

    } catch (err) {
        console.error(
            'Admin session check failed:',
            err
        );

        showAuthenticationRequired();

        return false;
    }
}

const pendingChanges = new Map();

let currentRows = [];
let initialDisplayYear = null;
let initialDisplayMonth = null;
let currentAnchor = null;
let availabilityStatusTimer = null;
let hasConflicts = false;

function updateActionButtons() {
    const hasPendingChanges =
        pendingChanges.size > 0;

    cancelChangesButton.disabled =
        !hasPendingChanges;

    saveChangesButton.disabled =
        !hasPendingChanges;

    saveChangesButton.textContent =
        hasConflicts
            ? 'Override Changes'
            : 'Save Changes';
}

function updateConflictState() {
    hasConflicts =
        Array.from(
            pendingChanges.values()
        ).some(
            change =>
                change.conflict === true
        );

    updateActionButtons();
}

function preserveEditorState() {
    const changes =
        Array.from(
            pendingChanges.entries()
        ).map(
            ([id, change]) => ({
                id,
                originalStatus:
                    change.originalStatus,
                status:
                    change.status,
                conflict:
                    change.conflict === true
            })
        );

    const editorState = {
        currentAnchor,
        initialDisplayYear,
        initialDisplayMonth,
        pendingChanges: changes
    };

    sessionStorage.setItem(
        EDITOR_STATE_STORAGE_KEY,
        JSON.stringify(editorState)
    );
}

function restoreEditorState() {
    const storedState =
        sessionStorage.getItem(
            EDITOR_STATE_STORAGE_KEY
        );

    if (!storedState) {
        return null;
    }

    try {
        const editorState =
            JSON.parse(
                storedState
            );

        if (
            !editorState ||
            !Array.isArray(
                editorState.pendingChanges
            )
        ) {
            return null;
        }

        if (
            Number.isInteger(
                editorState.initialDisplayYear
            ) &&
            Number.isInteger(
                editorState.initialDisplayMonth
            )
        ) {
            initialDisplayYear =
                editorState.initialDisplayYear;

            initialDisplayMonth =
                editorState.initialDisplayMonth;
        }

        for (
            const change of
            editorState.pendingChanges
        ) {
            if (
                !Number.isInteger(
                    change.id
                ) ||
                !STATUS_CYCLE.includes(
                    change.originalStatus
                ) ||
                !STATUS_CYCLE.includes(
                    change.status
                )
            ) {
                continue;
            }

            pendingChanges.set(
                change.id,
                {
                    originalStatus:
                        change.originalStatus,
                    status:
                        change.status,
                    conflict:
                        change.conflict === true
                }
            );
        }

        updateConflictState();

        return (
            typeof editorState.currentAnchor ===
                'string'
                ? editorState.currentAnchor
                : null
        );

    } catch (err) {
        console.error(
            'Unable to restore availability editor state:',
            err
        );

        return null;

    } finally {
        sessionStorage.removeItem(
            EDITOR_STATE_STORAGE_KEY
        );
    }
}

function redirectToAuthentication() {
    preserveEditorState();

    window.location.assign(
        '/admin/?return=/dev3/'
    );
}

/*
 * Return today's local calendar date in YYYY-MM-DD format.
 *
 * The availability API expects the browser to explicitly pass
 * an anchor date.
 */
function getTodayAnchor() {
    const today = new Date();

    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

/*
 * Determine if a week is in the past, so that the formatting can be updated.
 */
function isHistoricalWeek(week) {
    const today = getTodayAnchor();

    return week.week_end < today;
}

/*
 * Add or subtract whole calendar days from a YYYY-MM-DD value.
 */
function addDays(dateString, days) {
    const [year, month, day] =
        dateString.split('-').map(Number);

    const date = new Date(
        year,
        month - 1, //Remember dates in JS is 0 based and my data is 1 based.
        day
    );

    date.setDate(
        date.getDate() + days
    );

    const updatedYear = date.getFullYear();

    const updatedMonth = String(
        date.getMonth() + 1
    ).padStart(2, '0');

    const updatedDay = String(
        date.getDate()
    ).padStart(2, '0');

    return `${updatedYear}-${updatedMonth}-${updatedDay}`;
}

/*
 * Return the year and month of the first display period
 * represented by the API response.
 */
function getFirstDisplayPeriod(rows) {
    if (rows.length === 0) {
        return null;
    }

    return {
        year: rows[0].iso_year,
        month: rows[0].display_month
    };
}

/*
 * Prevent browsing earlier than the initial current-month window.
 */
function updatePreviousButton() {
    const currentPeriod =
        getFirstDisplayPeriod(currentRows);

    if (!currentPeriod) {
        previousButton.disabled = true;
        return;
    }

    previousButton.disabled =
        currentPeriod.year === initialDisplayYear &&
        currentPeriod.month === initialDisplayMonth;
}

/*
 * Group the flat availability rows returned by the API into
 * their stored ISO-year/display-month combinations.
 */
function groupByDisplayMonth(rows) {
    const groups = new Map();

    for (const row of rows) {
        const key = `${row.iso_year}-${row.display_month}`;

        if (!groups.has(key)) {
            groups.set(key, {
                year: row.iso_year,
                month: row.display_month,
                weeks: []
            });
        }

        groups.get(key).weeks.push(row);
    }

    return Array.from(groups.values());
}

/*
 * Determine whether the returned dataset contains the full
 * configured display window.
 */
function hasFullDisplayWindow(rows) {
    const groups = groupByDisplayMonth(rows);

    return groups.length === DISPLAY_MONTHS;
}

/*
 * Update controls at the forward edge of the generated
 * availability horizon.
 */
function updateForwardControls() {
    const hasFullWindow =
        hasFullDisplayWindow(
            currentRows
        );

    nextButton.hidden =
        !hasFullWindow;

    nextButton.disabled =
        !hasFullWindow;

    extendAvailabilityButton.hidden =
        hasFullWindow;
}

/*
 * Convert a database month/year into the month-card heading.
 *
 * Database:
 *   2026, 11
 *
 * Display:
 *   November 2026
 */
function getMonthHeading(year, month) {
    const date = new Date(year, month - 1, 1);

    return date.toLocaleDateString(
        'en-US',
        {
            month: 'long',
            year: 'numeric'
        }
    );
}


/*
 * Convert a YYYY-MM-DD database date into the short form
 * used by the week cards.
 *
 * 2026-11-16 -> Nov 16
 */
function formatWeekDate(dateString) {
    const [year, month, day] =
        dateString.split('-').map(Number);

    const date = new Date(year, month - 1, day);

    return date.toLocaleDateString(
        'en-US',
        {
            month: 'short',
            day: 'numeric'
        }
    );
}


/*
 * Translate database status values into the existing CSS
 * classes and public-facing labels.
 */
function getStatusPresentation(status) {
    const statusMap = {
        undefined: {
            cssClass: 'is-undefined',
            label: 'Not Defined'
        },

        available: {
            cssClass: 'is-available',
            label: 'Available'
        },

        partial: {
            cssClass: 'is-partial',
            label: 'Partial Availability'
        },

        unavailable: {
            cssClass: 'is-unavailable',
            label: 'Unavailable'
        }
    };

    return statusMap[status] || null;
}

/*
 * Return the next editable availability status.
 */
function getNextStatus(currentStatus) {
    const currentIndex =
        STATUS_CYCLE.indexOf(currentStatus);

    if (currentIndex === -1) {
        return STATUS_CYCLE[0];
    }

    return STATUS_CYCLE[
        (currentIndex + 1) %
        STATUS_CYCLE.length
    ];
}

/*
 * Record the locally edited status for one availability row.
 *
 * If the edited value returns to the original database value,
 * there is no longer a pending change.
 */
function updatePendingChange(
    availabilityId,
    originalStatus,
    newStatus
) {
    if (newStatus === originalStatus) {
        pendingChanges.delete(
            availabilityId
        );

        updateConflictState();

        return;
    }

    const existingChange =
        pendingChanges.get(
            availabilityId
        );

    pendingChanges.set(
        availabilityId,
        {
            originalStatus,
            status: newStatus,
            conflict:
                existingChange
                    ? existingChange.conflict === true
                    : false
        }
    );

    updateConflictState();
}

/*
 * Overlay pending local edits onto rows freshly returned
 * by the availability API.
 */
function applyPendingChanges(rows) {
    for (const row of rows) {
        const pending =
            pendingChanges.get(
                row.id
            );

        if (pending) {
            row.status =
                pending.status;
        }
    }

    return rows;
}

/*
 * Build the proposed availability update payload from the
 * current local edit buffer.
 */
function buildSavePayload() {
    const changes =
        Array.from(
            pendingChanges.entries()
        ).map(
            ([id, change]) => ({
                id,
                original_status:
                    change.originalStatus,
                status:
                    change.status
            })
        );

    return {
        changes
    };
}

/*
 * Build a user-facing description of availability conflicts.
 */
function getConflictMessage(
    conflicts,
    updatedCount
) {
    const conflictDescriptions =
        conflicts.map(
            conflict => {
                const originalPresentation =
                    getStatusPresentation(
                        conflict.original_status
                    );

                const currentPresentation =
                    getStatusPresentation(
                        conflict.current_status
                    );

                const requestedPresentation =
                    getStatusPresentation(
                        conflict.requested_status
                    );

                return (
                    `Week ${conflict.iso_week} ` +
                    `(${conflict.iso_year}) changed from ` +
                    `${originalPresentation.label} to ` +
                    `${currentPresentation.label}. ` +
                    `Your proposed value is ` +
                    `${requestedPresentation.label}.`
                );
            }
        );

    const savedMessage =
        updatedCount > 0
            ? (
                `${updatedCount} other ` +
                `${updatedCount === 1
                    ? 'change was'
                    : 'changes were'} saved. `
            )
            : '';

    return (
        savedMessage +
        conflictDescriptions.join(' ') +
        ' Review the conflict, then choose ' +
        'Override Changes or Cancel Changes.'
    );
}

/*
 * Create one week card from one availability database row.
 */
function createWeekRow(week) {
    const presentation =
        getStatusPresentation(week.status);

    if (!presentation) {
        return null;
    }

    const weekRow =
        document.createElement('button');

    weekRow.type = 'button';

    weekRow.dataset.availabilityId =
        week.id;

    weekRow.dataset.isoYear =
        week.iso_year;

    weekRow.dataset.isoWeek =
        week.iso_week;

    weekRow.dataset.status =
        week.status;

    const pendingChange =
        pendingChanges.get(
            week.id
        );

    const conflicted =
        pendingChange
            ? pendingChange.conflict === true
            : false;

    weekRow.dataset.conflict =
        conflicted
            ? 'true'
            : 'false';

    const historical =
        isHistoricalWeek(week);

    const cssClass = historical
        ? 'is-historical'
        : presentation.cssClass;
    weekRow.disabled =
        historical;

    weekRow.className =
        conflicted
            ? `week-row ${cssClass} is-conflict`
            : `week-row ${cssClass}`;

    const heading = document.createElement('div');
    heading.className = 'week-heading';


    const weekNumber = document.createElement('strong');
    weekNumber.textContent = `Week ${week.iso_week}`;


    const status = document.createElement('span');
    status.className = 'week-status';
    status.textContent = presentation.label;


    heading.append(
        weekNumber,
        status
    );


    const dates = document.createElement('span');
    dates.className = 'week-dates';

    dates.textContent =
        `${formatWeekDate(week.week_start)} - ` +
        `${formatWeekDate(week.week_end)}`;



    weekRow.append(
        heading,
        dates
    );

    if (!historical) {
        weekRow.addEventListener(
            'click',
            () => {
                const existingChange =
                    pendingChanges.get(
                        week.id
                    );

                const originalStatus =
                    existingChange
                        ? existingChange.originalStatus
                        : week.status;

                const nextStatus =
                    getNextStatus(
                        week.status
                    );

                week.status =
                    nextStatus;

                updatePendingChange(
                    week.id,
                    originalStatus,
                    nextStatus
                );
                const nextPresentation =
                    getStatusPresentation(
                        nextStatus
                    );

                weekRow.dataset.status =
                    nextStatus;

                const updatedChange =
                    pendingChanges.get(
                        week.id
                    );

                const currentConflict =
                    updatedChange
                        ? updatedChange.conflict === true
                        : false;

                weekRow.dataset.conflict =
                    currentConflict
                        ? 'true'
                        : 'false';

                weekRow.className =
                    currentConflict
                        ? `week-row ${nextPresentation.cssClass} is-conflict`
                        : `week-row ${nextPresentation.cssClass}`;

                status.textContent =
                    nextPresentation.label;
            }
        );
    }
    return weekRow;
}


/*
 * Create one month column and populate it with its visible weeks.
 */
function createMonthCard(group) {
    const article = document.createElement('article');
    article.className = 'month-card';


    const heading = document.createElement('h3');

    heading.textContent =
        getMonthHeading(
            group.year,
            group.month
        );


    const weekList = document.createElement('div');
    weekList.className = 'week-list';


    for (const week of group.weeks) {
        const weekRow = createWeekRow(week);

        if (weekRow) {
            weekList.appendChild(weekRow);
        }
    }


    article.append(
        heading,
        weekList
    );

    return article;
}


/*
 * Replace the current availability display with the rows
 * returned by the API.
 */
function renderAvailability(rows) {
    availabilityGrid.replaceChildren();

    const groups = groupByDisplayMonth(rows);

    for (const group of groups) {
        availabilityGrid.appendChild(
            createMonthCard(group)
        );
    }
}


/*
 * Request the initial availability window from the API.
 */
async function loadAvailability(
    anchor,
    applyPending = true
) {
    currentAnchor = anchor;

    const params = new URLSearchParams({
        personnel: PERSONNEL_CODE,
        activity: ACTIVITY_TYPE,
        anchor: anchor
    });

    const response = await fetch(
        `/api/availability?${params.toString()}`
    );

    if (!response.ok) {
        throw new Error(
            `Availability request failed: ${response.status}`
        );
    }

    const rows =
        await response.json();

    if (applyPending) {
        applyPendingChanges(
            rows
        );
    }

    currentRows =
        rows;

    if (
        initialDisplayYear === null &&
        initialDisplayMonth === null &&
        rows.length > 0
    ) {
        const initialPeriod =
            getFirstDisplayPeriod(rows);

        initialDisplayYear =
            initialPeriod.year;

        initialDisplayMonth =
            initialPeriod.month;
    }

    renderAvailability(rows);
    updatePreviousButton();

    updateForwardControls();
}

/*
 * Advance the display window by one Thursday-owned month.
 */
nextButton.addEventListener('click', () => {
    if (
        nextButton.disabled ||
        currentRows.length === 0
    ) {
        return;
    }
    const firstPeriod =
        getFirstDisplayPeriod(currentRows);

    const firstMonthRows =
        currentRows.filter(row =>
            row.iso_year === firstPeriod.year &&
            row.display_month === firstPeriod.month
        );

    const lastWeekOfFirstMonth =
        firstMonthRows[firstMonthRows.length - 1];

    const nextAnchor =
        addDays(
            lastWeekOfFirstMonth.week_end,
            1
        );

    loadAvailability(nextAnchor).catch((err) => {
        console.error(
            'Unable to load next availability window:',
            err
        );
    });
});

/*
 * Return the display window to the preceding Thursday-owned month.
 */
previousButton.addEventListener('click', () => {
    if (
        previousButton.disabled ||
        currentRows.length === 0
    ) {
        return;
    }

    const firstWeek = currentRows[0];

    const previousAnchor =
        addDays(
            firstWeek.week_start,
            -1
        );

    loadAvailability(previousAnchor).catch((err) => {
        console.error(
            'Unable to load previous availability window:',
            err
        );
    });
});

extendAvailabilityButton.addEventListener(
    'click',
    async () => {
        if (!currentAnchor) {
            return;
        }

        extendAvailabilityButton.disabled =
            true;

        showAvailabilityStatus(
            'Extending availability...',
            'info'
        );

        try {
            const response =
                await fetch(
                    '/api/admin/availability/extend',
                    {
                        method: 'POST',
                        credentials: 'same-origin',

                        headers: {
                            'Content-Type':
                                'application/json'
                        },

                        body: JSON.stringify({
                            personnel:
                                PERSONNEL_CODE,

                            activity:
                                ACTIVITY_TYPE

                        })
                    }
                );

            if (response.status === 401) {
                clearAvailabilityStatus();
                redirectToAuthentication();

                return;
            }

            if (!response.ok) {
                throw new Error(
                    `Availability extension failed: ${response.status}`
                );
            }

            const result =
                await response.json();

            if (!result.extended) {
                throw new Error(
                    'Availability extension was not confirmed'
                );
            }

            await loadAvailability(
                currentAnchor
            );

            showAvailabilityStatus(
                'Availability extended.',
                'success'
            );

        } catch (err) {
            console.error(
                'Unable to extend availability:',
                err
            );

            showAvailabilityStatus(
                'Unable to extend availability. Please try again.',
                'error'
            );

            extendAvailabilityButton.disabled =
                false;
        }
    }
);

/*
 * End the administrator session and return to the
 * public availability view.
 */
signOutButton.addEventListener(
    'click',
    async () => {
        if (pendingChanges.size > 0) {
            const confirmed =
                window.confirm(
                    'You have unsaved availability changes. ' +
                    'Signing out will discard them. Continue?'
                );

            if (!confirmed) {
                return;
            }
        }

        signOutButton.disabled = true;

        showAvailabilityStatus(
            'Signing out...',
            'info'
        );

        try {
            const response =
                await fetch(
                    '/api/admin/logout',
                    {
                        method: 'POST',
                        credentials: 'same-origin'
                    }
                );

            const result =
                await response.json();

            if (
                !response.ok ||
                !result.logged_out
            ) {
                throw new Error(
                    result.error ||
                    `Sign out failed: ${response.status}`
                );
            }

            /*
             * Discard any pending editor state only after
             * the server confirms logout.
             */
            pendingChanges.clear();
            updateConflictState();

            sessionStorage.removeItem(
                EDITOR_STATE_STORAGE_KEY
            );

            window.location.assign(
                '/dev2/'
            );

        } catch (err) {
            console.error(
                'Administrator sign out failed:',
                err
            );

            showAvailabilityStatus(
                'Unable to sign out. Your changes have been preserved.',
                'error'
            );

            signOutButton.disabled = false;
        }
    }
);

cancelChangesButton.addEventListener(
    'click',
    async () => {
        if (
            pendingChanges.size === 0 ||
            !currentAnchor
        ) {
            return;
        }

        cancelChangesButton.disabled = true;
        saveChangesButton.disabled = true;

        try {
            /*
             * Reload authoritative database values without
             * overlaying the pending local edits.
             */
            await loadAvailability(
                currentAnchor,
                false
            );

            /*
             * Only discard pending edits after the reload
             * has completed successfully.
             */
            pendingChanges.clear();
            updateConflictState();

            showAvailabilityStatus(
                'Availability changes cancelled.',
                'success'
            );

        } catch (err) {
            console.error(
                'Unable to restore availability:',
                err
            );

            showAvailabilityStatus(
                'Unable to cancel changes. Your proposed changes have been preserved.',
                'error'
            );

            updateConflictState();
        }
    }
);

saveChangesButton.addEventListener(
    'click',
    async () => {
        if (
            pendingChanges.size === 0 ||
            !currentAnchor
        ) {
            return;
        }

        const payload =
            buildSavePayload();

        saveChangesButton.disabled =
            true;

        cancelChangesButton.disabled =
            true;

        showAvailabilityStatus(
            'Saving availability changes...',
            'info'
        );

        try {
            const response =
                await fetch(
                    '/api/admin/availability/save',
                    {
                        method: 'POST',
                        credentials: 'same-origin',

                        headers: {
                            'Content-Type':
                                'application/json'
                        },

                        body:
                            JSON.stringify(
                                payload
                            )
                    }
                );

            if (response.status === 401) {
                clearAvailabilityStatus();
                redirectToAuthentication();
                return;
            }

            const result =
                await response.json();

            if (!response.ok) {
                throw new Error(
                    result.error ||
                    `Availability save failed: ${response.status}`
                );
            }

            if (!result.saved) {
                throw new Error(
                    'Availability save was not confirmed'
                );
            }

            const conflicts =
                Array.isArray(
                    result.conflicts
                )
                    ? result.conflicts
                    : [];

            const conflictIds =
                new Set(
                    conflicts.map(
                        conflict =>
                            conflict.id
                    )
                );

            /*
             * Remove changes that were successfully committed.
             * Leave conflicting proposals in the local buffer.
             */
            for (
                const change of
                payload.changes
            ) {
                if (
                    !conflictIds.has(
                        change.id
                    )
                ) {
                    pendingChanges.delete(
                        change.id
                    );
                }
            }

            /*
             * For each conflict, the current database value
             * becomes the new concurrency baseline.
             *
             * The user's proposed status remains unchanged.
             */
            for (
                const conflict of
                conflicts
            ) {
                const pending =
                    pendingChanges.get(
                        conflict.id
                    );

                if (!pending) {
                    continue;
                }

                pending.originalStatus =
                    conflict.current_status;

                pending.conflict =
                    true;
            }

            updateConflictState();

            await loadAvailability(
                currentAnchor
            );

            if (conflicts.length > 0) {
                showAvailabilityStatus(
                    getConflictMessage(
                        conflicts,
                        result.updated
                    ),
                    'error'
                );

                return;
            }

            showAvailabilityStatus(
                'Availability changes saved.',
                'success'
            );

        } catch (err) {
            console.error(
                'Unable to save availability:',
                err
            );

            showAvailabilityStatus(
                'Unable to save availability changes. Your changes have been preserved.',
                'error'
            );
            updateActionButtons();
        }
    }
);


/*
 * Initial administrator page load.
 *
 * Availability is loaded only after the server confirms
 * that the browser has an active administrator session.
 */
async function initializeAdminAvailability() {
    updateActionButtons();

    const authenticated =
        await checkAdminSession();

    if (!authenticated) {
        return;
    }

    const restoredAnchor =
        restoreEditorState();

    updateActionButtons();

    try {
        await loadAvailability(
            restoredAnchor ||
            getTodayAnchor()
        );
    } catch (err) {
        console.error(
            'Unable to load availability:',
            err
        );
    }
}

initializeAdminAvailability();
