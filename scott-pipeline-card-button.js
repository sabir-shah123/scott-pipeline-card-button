// Add this at the top of scott-pipeline-card-button.js
// if (!window.location.href.includes('/location/pI3WQlXgW4YnNodDT42K/')) {
//     console.log('[Deal] Script skipped - wrong location');
//     return;
// }

(async function () {
    'use strict';

    // ----- CONFIGURATION -----
    const TARGET_PIPELINE_ID = 'Kls9XrO1yp88XWjC7o4N';
    const TARGET_PIPELINE_NAME = 'Deals';
    const FIELD_ID_DEAL_ADDRESS = '4aljAueU6oRyioqaYksq';

    // ----- STATE -----
    let state = {
        locationId: null,
        targetPipeline: null,
        opportunities: [],        // will be filled async
        opportunityMap: {}        // quick lookup by id
    };

    // Flag to enable/disable feature
    let isActive = false;
    let cardObserver = null;

    // ----- HELPERS -----
    function normalizeText(value) {
        return value ? value.toString().trim().toLowerCase() : '';
    }

    function getCustomFieldValue(opportunity, fieldId) {
        if (!opportunity.customFields) return null;
        for (const cf of opportunity.customFields) {
            if (cf.id === fieldId) {
                return cf.fieldValueString ?? cf.fieldValueNumber ?? cf.value ?? cf.fieldValue ?? '';
            }
        }
        return null;
    }

    // ----- DROPDOWN HELPERS -----
    function getSelectedPipelineName() {
        const dropdown = document.getElementById('pipelineDropdDown-listview');
        if (!dropdown) return null;
        const wrapper = dropdown.querySelector('.hr-base-selection-overlay__wrapper');
        return wrapper ? wrapper.textContent.trim() : null;
    }

    // ----- API (same as dashboard) -----
    const API = {
        get: (url) => rest_api_call(url, 'GET'),
        put: (url, data) => rest_api_call(url, 'PUT', JSON.stringify(data), { json: true })
    };

    // ----- LOAD FORMULA SCRIPT (optional) -----
    function checkforformula404(callback) {
        return new Promise((resolve) => {
            if (typeof init_formula_404 !== 'undefined') {
                callback();
                resolve();
                return;
            }
            const script = document.createElement('script');
            script.id = 'formulaloadedf404';
            script.src = 'https://scripts.jdfunnel.com/script.php?id=webworker_init404formula';
            script.onload = () => { callback(); resolve(); };
            document.head.appendChild(script);
        });
    }

    // ----- FETCH PIPELINES (target only) -----
    async function fetchPipelines() {
        const res = await API.get(`opportunities/pipelines?locationId=${state.locationId}`);
        const pipelines = res.pipelines || [];
        state.targetPipeline = pipelines.find(p => p.id === TARGET_PIPELINE_ID);
        if (!state.targetPipeline) {
            state.targetPipeline = pipelines.find(p => normalizeText(p.name) === normalizeText(TARGET_PIPELINE_NAME));
        }
        if (!state.targetPipeline) {
            console.warn('[Deal] Target pipeline not found. Using first pipeline.');
            state.targetPipeline = pipelines[0] || null;
        }
    }

    // ----- FETCH OPPORTUNITIES (async, non-blocking) -----
    async function fetchOpportunities() {
        const res = await API.get(`opportunities/search?locationId=${state.locationId}&limit=500`);
        const opps = res.opportunities || [];
        state.opportunities = opps;
        state.opportunityMap = {};
        opps.forEach(o => { state.opportunityMap[o.id] = o; });
        console.log('[Deal] Fetched', opps.length, 'opportunities');
    }

    // ----- INJECT BUTTONS (immediate, no data needed) -----
    function injectDealButtons() {
        if (!isActive) return; // do nothing if feature is off

        const cards = document.querySelectorAll('.crm-opportunities-card-wrapper');
        cards.forEach(card => {
            if (card.querySelector('.deal-btn')) return;

            const header = card.querySelector('.crm-opportunities-card-header');
            if (!header) return;

            const contactId = header.getAttribute('data-contact-id');
            const opportunityId = header.getAttribute('id');
            if (!contactId || !opportunityId) return;

            // Find the footer row with icons
            const footer = card.querySelector('.flex.min-w-0.items-center.pt-2\\.5');
            if (!footer) {
                // Fallback: append to header
                const btn = document.createElement('button');
                btn.className = 'deal-btn';
                btn.textContent = 'Deal';
                btn.style.cssText = `
                    background: #2563eb; color: white; border: none;
                    border-radius: 4px; padding: 2px 6px; font-size: 11px;
                    cursor: pointer; margin-left: 6px; white-space: nowrap;
                `;
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openModal(opportunityId, contactId);
                });
                header.appendChild(btn);
                return;
            }

            // Create a new flex item for the button
            const item = document.createElement('div');
            item.className = 'mb-0.5 h-3.5 items-center'; // mimic icon container
            item.style.cssText = 'display:flex; align-items:center;';

            const btn = document.createElement('button');
            btn.className = 'deal-btn';
            btn.textContent = '🏃‍♂️‍➡️Make Deal';
            btn.style.cssText = `
                background: #2563eb; color: white; border: none;
                border-radius: 4px; padding: 2px 8px; font-size: 11px;
                cursor: pointer; white-space: nowrap; margin-right: 2px;
                height: 20px; line-height: 1;
            `;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                openModal(opportunityId, contactId);
            });

            item.appendChild(btn);
            footer.appendChild(item);
        });
    }

    // ----- REMOVE ALL BUTTONS -----
    function removeDealButtons() {
        document.querySelectorAll('.deal-btn').forEach(btn => {
            // Remove the button from its parent container (could be direct child of header or inside item div)
            const parent = btn.parentNode;
            if (parent && parent.classList.contains('mb-0.5')) {
                // it's inside a div that we created, remove that div
                parent.remove();
            } else {
                btn.remove();
            }
        });
        // Also remove any leftover empty containers? Not needed.
        console.log('[Deal] All deal buttons removed.');
    }

    // ----- TOGGLE FEATURE BASED ON DROPDOWN -----
    function toggleDealButtons() {
        const selected = getSelectedPipelineName();
        const shouldBeActive = (selected === 'Agent Outreach');

        if (shouldBeActive && !isActive) {
            // Turn ON
            isActive = true;
            console.log('[Deal] Feature activated (Agent Outreach selected).');
            // Inject buttons for existing cards
            injectDealButtons();
            // Start watching for new cards if not already watching
            if (!cardObserver) {
                const kanban = document.querySelector('.crm-opportunities-kanban');
                if (kanban) {
                    cardObserver = new MutationObserver(() => {
                        if (isActive) injectDealButtons();
                    });
                    cardObserver.observe(kanban, { childList: true, subtree: true });
                }
            }
        } else if (!shouldBeActive && isActive) {
            // Turn OFF
            isActive = false;
            console.log('[Deal] Feature deactivated (selected: ' + selected + ').');
            // Remove existing buttons
            removeDealButtons();
            // Disconnect observer
            if (cardObserver) {
                cardObserver.disconnect();
                cardObserver = null;
            }
        }
        // If already in correct state, do nothing
    }

    // ----- MODAL (uses state.opportunityMap) -----
    let modal = null;
    let currentOpportunityId = null;

    function createModal() {
        if (modal) return modal;

        const modalDiv = document.createElement('div');
        modalDiv.id = 'makeDealModal';
        modalDiv.style.cssText = `
            position: fixed; inset: 0; background: rgba(0,0,0,0.5);
            display: flex; align-items: center; justify-content: center;
            z-index: 9999; visibility: hidden; opacity: 0;
            transition: opacity 0.2s ease;
        `;

        const target = state.targetPipeline;
        let stageOptions = '';
        if (target && target.stages && target.stages.length > 0) {
            stageOptions = target.stages.map(s =>
                `<option value="${s.id}">${s.name}</option>`
            ).join('');
        } else {
            stageOptions = '<option value="">No stages available</option>';
        }

        modalDiv.innerHTML = `
            <div style="background: white; padding: 24px; border-radius: 8px; max-width: 450px; width: 100%; max-height: 90vh; overflow-y: auto; box-shadow: 0 10px 25px rgba(0,0,0,0.2);">
                <h3 style="margin: 0 0 16px 0; font-size: 18px; font-weight: 600;">Move to Deals Pipeline</h3>
                <div style="margin-bottom: 12px; background: #f9fafb; padding: 12px; border-radius: 4px;">
                    <div style="display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 4px;">
                        <span style="font-weight: 500;">Opportunity:</span>
                        <span id="dealName" style="text-align: right;">—</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 4px;">
                        <span style="font-weight: 500;">Business:</span>
                        <span id="dealBusiness" style="text-align: right;">—</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 4px;">
                        <span style="font-weight: 500;">Source:</span>
                        <span id="dealSource" style="text-align: right;">—</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; font-size: 14px;">
                        <span style="font-weight: 500;">Value:</span>
                        <span id="dealValue" style="text-align: right;">—</span>
                    </div>
                </div>
                <div style="margin-bottom: 12px;">
                    <label style="display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px;">Stage in Deals Pipeline</label>
                    <select id="dealStage" style="width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px;">
                        ${stageOptions}
                    </select>
                </div>
                <div style="margin-bottom: 16px;">
                    <label style="display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px;">Property Address</label>
                    <input type="text" id="dealAddress" placeholder="Enter address" style="width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px;">
                </div>
                <div style="display: flex; justify-content: flex-end; gap: 8px;">
                    <button id="cancelDealBtn" style="padding: 8px 16px; border: 1px solid #ccc; border-radius: 4px; background: #f5f5f5; cursor: pointer;">Cancel</button>
                    <button id="createDealBtn" style="padding: 8px 16px; border: none; border-radius: 4px; background: #2563eb; color: white; cursor: pointer;">Move to Deals</button>
                </div>
            </div>
        `;

        document.body.appendChild(modalDiv);
        modal = modalDiv;

        modal.querySelector('#cancelDealBtn').addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

        modal.querySelector('#createDealBtn').addEventListener('click', async function() {
            if (!currentOpportunityId) return;
            const selectedStageId = document.getElementById('dealStage').value;
            const address = document.getElementById('dealAddress').value.trim();

            if (!state.targetPipeline) {
                alert('Target pipeline not found.');
                return;
            }
            if (!selectedStageId) {
                alert('Please select a stage.');
                return;
            }

            const payload = {
                pipelineId: state.targetPipeline.id,
                pipelineStageId: selectedStageId,
                customFields: [
                    { id: FIELD_ID_DEAL_ADDRESS, fieldValue: address }
                ]
            };

            try {
                this.disabled = true;
                this.textContent = 'Moving...';
                await API.put(`opportunities/${currentOpportunityId}`, payload);
                alert('Opportunity moved to Deals!');
                // Refresh opportunities in background
                fetchOpportunities().catch(console.error);
                closeModal();
            } catch (error) {
                console.error(error);
                alert('Error: ' + (error.message || 'Unknown error'));
            } finally {
                this.disabled = false;
                this.textContent = 'Move to Deals';
            }
        });

        return modal;
    }

    function openModal(oppId, contactId) {
        currentOpportunityId = oppId;
        const modal = createModal();

        // Try to get data from state (might be still loading)
        const opp = state.opportunityMap[oppId] || null;
        if (opp) {
            document.getElementById('dealName').textContent = opp.name || '—';

            const card = document.querySelector(`.crm-opportunities-card-header[id="${oppId}"]`)?.closest('.crm-opportunities-card-wrapper');
            if (card) {
                const nameLink = card.querySelector('.crm-opportunities-card-name a');
                const name = nameLink ? nameLink.textContent.trim() : '—';
                document.getElementById('dealName').textContent = name;
                const rows = card.querySelectorAll('.crm-opportunities-card-fields table tbody tr');
                rows.forEach(row => {
                    const id = row.id;
                    const cells = row.querySelectorAll('td');
                    if (id === 'companyName' && cells.length > 1) {
                        document.getElementById('dealBusiness').textContent = cells[1].textContent.trim() || '—';
                    } else if (id === 'source' && cells.length > 1) {
                        document.getElementById('dealSource').textContent = cells[1].textContent.trim() || '—';
                    } else if (id === 'monetaryValue' && cells.length > 1) {
                        document.getElementById('dealValue').textContent = cells[1].textContent.trim() || '—';
                    }
                });
                // Pre-fill address
                const currentAddress = opp ? getCustomFieldValue(opp, FIELD_ID_DEAL_ADDRESS) : '';
                document.getElementById('dealAddress').value = currentAddress || '';
                // Set stage dropdown to first option (user will choose)
                const stageSelect = document.getElementById('dealStage');
                if (stageSelect.options.length > 0) stageSelect.selectedIndex = 0;
            }
        } else {
            // If opportunity not loaded yet, show loading placeholder and fetch on demand
            document.getElementById('dealName').textContent = 'Loading...';
            // Fetch the specific opportunity
            API.get(`opportunities/${oppId}`).then(res => {
                const oppData = res.opportunity || res;
                if (oppData) {
                    state.opportunityMap[oppId] = oppData;
                    // Update modal fields
                    document.getElementById('dealName').textContent = oppData.name || '—';
                    // Also update address
                    const addr = getCustomFieldValue(oppData, FIELD_ID_DEAL_ADDRESS);
                    document.getElementById('dealAddress').value = addr || '';
                    // Stage dropdown already set.
                }
            }).catch(console.error);
        }

        modal.style.visibility = 'visible';
        modal.style.opacity = '1';
    }

    function closeModal() {
        if (modal) {
            modal.style.visibility = 'hidden';
            modal.style.opacity = '0';
        }
        currentOpportunityId = null;
    }

    // ----- SETUP DROPDOWN WATCHER -----
    function watchDropdownChanges() {
        const dropdown = document.getElementById('pipelineDropdDown-listview');
        if (!dropdown) {
            // retry later
            setTimeout(watchDropdownChanges, 500);
            return;
        }

        // We need to detect when the displayed text changes.
        // The text is inside .hr-base-selection-overlay__wrapper.
        // We'll observe the dropdown for subtree changes and check the text.
        const wrapper = dropdown.querySelector('.hr-base-selection-overlay__wrapper');
        if (!wrapper) {
            setTimeout(watchDropdownChanges, 500);
            return;
        }

        // Initial toggle based on current selection
        toggleDealButtons();

        // Observe changes to the wrapper's text content or to the dropdown itself
        const observer = new MutationObserver(() => {
            const selected = getSelectedPipelineName();
            // Only toggle if the selection actually changed (to avoid loops)
            // We can store previous value
            const current = selected;
            if (current !== observer._lastValue) {
                observer._lastValue = current;
                toggleDealButtons();
            }
        });

        // Watch for changes in the dropdown's subtree (e.g., when text changes)
        observer.observe(dropdown, {
            childList: true,
            subtree: true,
            characterData: true
        });
        observer._lastValue = getSelectedPipelineName();

        console.log('[Deal] Watching dropdown changes.');
    }

    // ----- INITIALIZATION (fast) -----
    async function initialize() {
        if (!document.querySelector('.crm-opportunities-kanban')) {
            console.log('[Deal] No kanban cards – exiting.');
            return;
        }

        await checkforformula404(async () => {
            try {
                const location = await AppUtils.Utilities.getCurrentLocation();
                state.locationId = location.id;

                // Fetch pipelines (needed for dropdown)
                await fetchPipelines();

                // Start watching dropdown changes (this will also trigger initial toggle)
                watchDropdownChanges();

                // Also fetch opportunities (async) for modal data
                fetchOpportunities().catch(console.error);
            } catch (error) {
                console.error('Deal Init error:', error);
            }
        });
    }

    // ----- START (route watcher) -----
    function initWatcher() {
        const checkRoute = () => {
            try {
                const route = AppUtils.RouteHelper.getCurrentRoute();
                if (document.querySelector('.crm-opportunities-kanban')) {
                    initialize();
                }
            } catch (e) {
                setTimeout(checkRoute, 1000);
            }
        };
        window.addEventListener('routeChangeEvent', checkRoute);
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', checkRoute);
        } else {
            checkRoute();
        }
    }

    initWatcher();
})();
