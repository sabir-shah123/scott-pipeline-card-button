(async function () {
    'use strict';

    // ----- CONFIGURATION -----
    const TARGET_PIPELINE_ID = 'Kls9XrO1yp88XWjC7o4N';
    const TARGET_PIPELINE_NAME = 'Deals';

    // Custom Field IDs
    const FIELD_ID_DEAL_ADDRESS = '4aljAueU6oRyioqaYksq';
    const FIELD_ID_OFFER_PRICE = 'NHt8NHT2eCBs0KE7PFmw';
    const FIELD_ID_MARKETING_PRICE = '9fBqsruBvZZ7NxIpdQvW';
    const FIELD_ID_CLOSING_DATE = 'WmxWhMACpl2LbUylwmZ8';

    // ----- ALLOWED LOCATION IDs -----
    const ALLOWED_LOCATION_IDS = [
        'pI3WQlXgW4YnNodDT42K'
    ];

    // ----- URL CHECK FUNCTIONS -----
    function getLocationIdFromUrl() {
        const match = window.location.pathname.match(/\/location\/([^\/]+)\//);
        return match ? match[1] : null;
    }

    function isOpportunitiesPage() {
        return window.location.pathname.includes('/opportunities');
    }

    // ----- STATE & OBSERVERS -----
    let state = {
        locationId: null,
        targetPipeline: null,
        opportunities: [],
        opportunityMap: {}
    };
    let isActive = false;
    let cardObserver = null;
    let sidebarObserver = null;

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

    function formatDateForAPI(dateStr) {
        if (!dateStr) return null;
        const d = new Date(dateStr);
        if (isNaN(d)) return null;
        const pad = (n) => String(n).padStart(2, '0');
        const year = d.getFullYear();
        const month = pad(d.getMonth() + 1);
        const day = pad(d.getDate());
        const offset = -d.getTimezoneOffset();
        const sign = offset >= 0 ? '+' : '-';
        const absOffset = Math.abs(offset);
        const hours = pad(Math.floor(absOffset / 60));
        const minutes = pad(absOffset % 60);
        const tz = `${sign}${hours}:${minutes}`;
        return `${year}-${month}-${day}T00:00:00${tz}`;
    }

    function getSelectedPipelineName() {
        const dropdown = document.getElementById('pipelineDropdDown-listview');
        if (!dropdown) return null;
        const wrapper = dropdown.querySelector('.hr-base-selection-overlay__wrapper');
        const text = wrapper ? wrapper.textContent.trim() : null;
        return text;
    }

    // ----- API -----
    const API = {
        get: (url) => rest_api_call(url, 'GET'),
        put: (url, data) => rest_api_call(url, 'PUT', JSON.stringify(data), { json: true }),
        post: (url, data) => rest_api_call(url, 'POST', JSON.stringify(data), { json: true })
    };

    // ----- LOAD FORMULA SCRIPT -----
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

    // ----- FETCH PIPELINES -----
    async function fetchPipelines() {
        const res = await API.get(`opportunities/pipelines?locationId=${state.locationId}`);
        const pipelines = res.pipelines || [];
        state.targetPipeline = pipelines.find(p => p.id === TARGET_PIPELINE_ID);
        if (!state.targetPipeline) {
            state.targetPipeline = pipelines.find(p => normalizeText(p.name) === normalizeText(TARGET_PIPELINE_NAME));
        }
        if (!state.targetPipeline) {
            state.targetPipeline = pipelines[0] || null;
        }
    }

    async function fetchOpportunities() {
        const res = await API.get(`opportunities/search?locationId=${state.locationId}&limit=500`);
        const opps = res.opportunities || [];
        state.opportunities = opps;
        state.opportunityMap = {};
        opps.forEach(o => { state.opportunityMap[o.id] = o; });
    }

    // ----- DEAL NOTES TAB VISIBILITY -----
    function addDealNotesStyle() {
        if (document.getElementById('deal-notes-style')) return;
        const style = document.createElement('style');
        style.id = 'deal-notes-style';
        style.textContent = `
            #modal[data-pipeline]:not([data-pipeline="Deals"]) .deal-notes-tab-item {
                display: none !important;
            }
        `;
        document.head.appendChild(style);
    }

    function removeDealNotesStyle() {
        const style = document.getElementById('deal-notes-style');
        if (style) style.remove();
    }

    function updateDealNotesTabVisibility() {
        const modal = document.getElementById('modal');
        if (!modal) return;

        const sidebar = modal.querySelector('.wrapperHeader');
        if (!sidebar) {
            setTimeout(updateDealNotesTabVisibility, 200);
            return;
        }

        const buttons = Array.from(sidebar.querySelectorAll('button'));
        const dealNotesBtn = buttons.find(btn => btn.textContent.trim() === 'DEAL NOTES');
        if (!dealNotesBtn) return;

        let listItem = dealNotesBtn.closest('.wrapperHeader > div');
        if (!listItem) {
            let el = dealNotesBtn.parentNode;
            while (el && el.parentNode !== sidebar) {
                el = el.parentNode;
            }
            if (el && el.parentNode === sidebar) listItem = el;
        }
        if (!listItem) return;

        listItem.classList.add('deal-notes-tab-item');

        const pipeline = getSelectedPipelineName();
        modal.setAttribute('data-pipeline', pipeline || '');
    }

    // ----- SIDEBAR OBSERVER -----
    function setupSidebarObserver() {
        if (sidebarObserver) return;

        const modal = document.getElementById('modal');
        if (!modal) return;
        const sidebar = modal.querySelector('.wrapperHeader');
        if (!sidebar) {
            setTimeout(setupSidebarObserver, 200);
            return;
        }

        sidebarObserver = new MutationObserver(() => {
            updateDealNotesTabVisibility();
        });
        sidebarObserver.observe(sidebar, { childList: true, subtree: false });
    }

    function disconnectSidebarObserver() {
        if (sidebarObserver) {
            sidebarObserver.disconnect();
            sidebarObserver = null;
        }
    }

    // ----- MODAL OBSERVER -----
    let modalObserver = null;
    function setupModalObserver() {
        if (modalObserver) return;
        modalObserver = new MutationObserver((mutations) => {
            for (const m of mutations) {
                for (const node of m.addedNodes) {
                    if (node.nodeType === 1) {
                        if (node.id === 'modal' || node.querySelector?.('#modal')) {
                            setTimeout(() => {
                                updateDealNotesTabVisibility();
                                setupSidebarObserver();
                            }, 250);
                            return;
                        }
                    }
                }
            }
        });
        modalObserver.observe(document.body, { childList: true, subtree: true });
    }

    function disconnectModalObserver() {
        if (modalObserver) {
            modalObserver.disconnect();
            modalObserver = null;
        }
    }

    // ----- INJECT BUTTONS -----
    function injectDealButtons() {
        if (!isActive) return;
        const cards = document.querySelectorAll('.crm-opportunities-card-wrapper');
        let added = 0;
        cards.forEach(card => {
            if (card.querySelector('.deal-btn')) return;
            const header = card.querySelector('.crm-opportunities-card-header');
            if (!header) return;
            const contactId = header.getAttribute('data-contact-id');
            const opportunityId = header.getAttribute('id');
            if (!contactId || !opportunityId) return;

            const footer = card.querySelector('.flex.min-w-0.items-center.pt-2\\.5');
            if (!footer) {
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
                added++;
                return;
            }

            const item = document.createElement('div');
            item.className = 'mb-0.5 h-3.5 items-center';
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
            added++;
        });
    }

    function removeDealButtons() {
        document.querySelectorAll('.deal-btn').forEach(btn => {
            const parent = btn.parentNode;
            if (parent && parent.classList.contains('mb-0.5')) {
                parent.remove();
            } else {
                btn.remove();
            }
        });
        document.querySelectorAll('.mb-0.5.h-3\\.5.items-center').forEach(el => {
            if (!el.hasChildNodes()) el.remove();
        });
    }

    function disconnectCardObserver() {
        if (cardObserver) {
            cardObserver.disconnect();
            cardObserver = null;
        }
    }

    // ----- TOGGLE -----
    function toggleDealButtons() {
        const selected = getSelectedPipelineName();
        const shouldBeActive = (selected === 'Agent Outreach');

        if (shouldBeActive && !isActive) {
            isActive = true;
            injectDealButtons();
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
            isActive = false;
            removeDealButtons();
            disconnectCardObserver();
        }

        updateDealNotesTabVisibility();
    }

    // ----- CUSTOM MAKE DEAL MODAL -----
    let modal = null;
    let currentOpportunityId = null;
    let currentContactId = null;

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
                <h3 style="margin: 0 0 16px 0; font-size: 18px; font-weight: 600;">Create Deal in Deals Pipeline</h3>
                <div style="margin-bottom: 12px; background: #f9fafb; padding: 12px; border-radius: 4px;">
                    <div style="display: flex; justify-content: space-between; font-size: 14px;">
                        <span style="font-weight: 500;">Opportunity:</span>
                        <span id="dealName" style="text-align: right;">—</span>
                    </div>
                </div>
                <div style="margin-bottom: 12px;">
                    <label style="display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px;">Stage in Deals Pipeline</label>
                    <select id="dealStage" style="width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px;">
                        ${stageOptions}
                    </select>
                </div>
                <div style="margin-bottom: 12px;">
                    <label style="display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px;">Property Address</label>
                    <input type="text" id="dealAddress" placeholder="Enter address" style="width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px;">
                </div>
                <div style="margin-bottom: 12px;">
                    <label style="display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px;">Offer Price</label>
                    <input type="number" id="dealOfferPrice" step="0.01" placeholder="Enter offer price" style="width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px;">
                </div>
                <div style="margin-bottom: 12px;">
                    <label style="display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px;">Marketing Price</label>
                    <input type="number" id="dealMarketingPrice" step="0.01" placeholder="Enter marketing price" style="width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px;">
                </div>
                <div style="margin-bottom: 16px;">
                    <label style="display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px;">Closing Date</label>
                    <input type="date" id="dealClosingDate" style="width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px;">
                </div>
                <div style="display: flex; justify-content: flex-end; gap: 8px;">
                    <button id="cancelDealBtn" style="padding: 8px 16px; border: 1px solid #ccc; border-radius: 4px; background: #f5f5f5; cursor: pointer;">Cancel</button>
                    <button id="createDealBtn" style="padding: 8px 16px; border: none; border-radius: 4px; background: #2563eb; color: white; cursor: pointer;">Create Deal</button>
                </div>
            </div>
        `;

        document.body.appendChild(modalDiv);
        modal = modalDiv;

        modal.querySelector('#cancelDealBtn').addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

        modal.querySelector('#createDealBtn').addEventListener('click', async function () {
            if (!currentOpportunityId || !currentContactId) return;
            const selectedStageId = document.getElementById('dealStage').value;
            const address = document.getElementById('dealAddress').value.trim();
            const offerPrice = document.getElementById('dealOfferPrice').value.trim();
            const marketingPrice = document.getElementById('dealMarketingPrice').value.trim();
            const closingDate = document.getElementById('dealClosingDate').value;

            if (!state.targetPipeline) {
                alert('Target pipeline not found.');
                return;
            }
            if (!selectedStageId) {
                alert('Please select a stage.');
                return;
            }

            const name = document.getElementById('dealName').textContent.trim();
            const customFields = [];
            if (address) {
                customFields.push({ id: FIELD_ID_DEAL_ADDRESS, fieldValue: address });
            }
            if (offerPrice) {
                const num = parseFloat(offerPrice);
                if (!isNaN(num)) customFields.push({ id: FIELD_ID_OFFER_PRICE, fieldValue: num });
            }
            if (marketingPrice) {
                const num = parseFloat(marketingPrice);
                if (!isNaN(num)) customFields.push({ id: FIELD_ID_MARKETING_PRICE, fieldValue: num });
            }
            if (closingDate) {
                const formattedDate = formatDateForAPI(closingDate);
                if (formattedDate) customFields.push({ id: FIELD_ID_CLOSING_DATE, fieldValue: formattedDate });
            }

            const payload = {
                locationId: state.locationId,
                contactId: currentContactId,
                name: name || 'New Deal',
                pipelineId: state.targetPipeline.id,
                pipelineStageId: selectedStageId,
                status: 'open',
                customFields: customFields
            };

            try {
                this.disabled = true;
                this.textContent = 'Creating...';
                await API.post('opportunities/', payload);
                alert('Deal created successfully!');
                fetchOpportunities().catch(console.error);
                closeModal();
            } catch (error) {
                console.error(error);
                alert('Error: ' + (error.message || 'Unknown error'));
            } finally {
                this.disabled = false;
                this.textContent = 'Create Deal';
            }
        });

        return modal;
    }

    function openModal(oppId, contactId) {
        currentOpportunityId = oppId;
        currentContactId = contactId;
        const modal = createModal();

        const opp = state.opportunityMap[oppId] || null;
        if (opp) {
            document.getElementById('dealName').textContent = opp.name || '—';
            const currentAddress = getCustomFieldValue(opp, FIELD_ID_DEAL_ADDRESS);
            document.getElementById('dealAddress').value = currentAddress || '';
            const stageSelect = document.getElementById('dealStage');
            if (stageSelect.options.length > 0) stageSelect.selectedIndex = 0;
        } else {
            document.getElementById('dealName').textContent = 'Loading...';
            API.get(`opportunities/${oppId}`).then(res => {
                const oppData = res.opportunity || res;
                if (oppData) {
                    state.opportunityMap[oppId] = oppData;
                    document.getElementById('dealName').textContent = oppData.name || '—';
                    const addr = getCustomFieldValue(oppData, FIELD_ID_DEAL_ADDRESS);
                    document.getElementById('dealAddress').value = addr || '';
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
        currentContactId = null;
    }

    function removeModal() {
        if (modal) {
            modal.remove();
            modal = null;
        }
    }

    // ----- DROPDOWN WATCHER -----
    function watchDropdownChanges() {
        const dropdown = document.getElementById('pipelineDropdDown-listview');
        if (!dropdown) {
            setTimeout(watchDropdownChanges, 500);
            return;
        }
        const wrapper = dropdown.querySelector('.hr-base-selection-overlay__wrapper');
        if (!wrapper) {
            setTimeout(watchDropdownChanges, 500);
            return;
        }

        toggleDealButtons();

        const observer = new MutationObserver(() => {
            toggleDealButtons();
        });
        observer.observe(dropdown, { childList: true, subtree: true, characterData: true });
    }

    // ----- CLEANUP FUNCTION -----
    function cleanup() {
        removeDealNotesStyle();
        removeDealButtons();
        disconnectCardObserver();
        disconnectSidebarObserver();
        disconnectModalObserver();
        removeModal();
        isActive = false;
    }

    // ----- INITIALIZATION -----
    async function initialize() {
        if (!document.querySelector('.crm-opportunities-kanban')) {
            return;
        }
        addDealNotesStyle();
        await checkforformula404(async () => {
            try {
                const location = await AppUtils.Utilities.getCurrentLocation();
                state.locationId = location.id;
                await fetchPipelines();
                watchDropdownChanges();
                fetchOpportunities().catch(console.error);
                setupModalObserver();
            } catch (error) {
                console.error('Deal Init error:', error);
            }
        });
    }

    // ----- ROUTE WATCHER -----
    function initWatcher() {
        const checkRoute = () => {
            if (document.querySelector('.crm-opportunities-kanban')) {
                initialize();
            }
        };
        window.addEventListener('routeChangeEvent', checkRoute);
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', checkRoute);
        } else {
            checkRoute();
        }
    }

    // ----- MAIN EXECUTION -----
    const currentLocId = getLocationIdFromUrl();
    const locationAllowed = currentLocId && ALLOWED_LOCATION_IDS.includes(currentLocId);
    const pageAllowed = isOpportunitiesPage();

    if (locationAllowed && pageAllowed) {
        console.log(`%c[Deal Script] %cENABLED ✅ for location ${currentLocId} on Opportunities page.`, 'color: #2563eb; font-weight: bold;', 'color: green; font-weight: bold;');
        initWatcher();
    } else {
        console.log(`%c[Deal Script] %cDISABLED ❌ (Location: ${currentLocId || 'N/A'} | Page: ${pageAllowed ? 'Opportunities' : 'Not Opportunities'})`, 'color: #2563eb; font-weight: bold;', 'color: red; font-weight: bold;');
        // Remove any leftovers from previous allowed runs
        cleanup();
    }
})();
