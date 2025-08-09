// Utilities 
const qs = sel => document.querySelector(sel);
const qsa = sel => document.querySelectorAll(sel);

function uid() { return 'id_' + Date.now() + '_' + Math.floor(Math.random()*1000); }

// format date/time into HTML with separate date and time for consistent alignment
function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d)) return '-';
  const dateStr = d.toLocaleDateString();
  const timeStr = d.toLocaleTimeString();
  return `<span class="date">${dateStr}</span><span class="time">${timeStr}</span>`;
}

// Modal helper that returns a Promise resolved with result
function showModal({emoji='❗', title='', body='', primary='OK', secondary=null, primaryCls='btn', secondaryCls='btn'}) {
  return new Promise(resolve => {
    const root = qs('#modalRoot');
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal-card">
        <div class="modal-emoji">${emoji}</div>
        <div class="modal-title">${title}</div>
        <div class="modal-body">${body}</div>
        <div class="modal-controls"></div>
      </div>
    `;
    const controls = overlay.querySelector('.modal-controls');
    if (secondary) {
      const sbtn = document.createElement('button');
      sbtn.className = secondaryCls;
      sbtn.textContent = secondary;
      sbtn.onclick = () => {
        root.removeChild(overlay);
        resolve({action:'secondary'});
      };
      controls.appendChild(sbtn);
    }
    const pbtn = document.createElement('button');
    pbtn.className = primaryCls;
    pbtn.textContent = primary;
    pbtn.onclick = () => {
      root.removeChild(overlay);
      resolve({action:'primary'});
    };
    controls.appendChild(pbtn);

    root.appendChild(overlay);
  });
}

// specialized popups modals
function showQuestionModal(title, body) {
  return showModal({
    emoji: '❓',
    title,
    body,
    primary: 'Yes',
    secondary: 'No',
    primaryCls: 'btn',
    secondaryCls: 'btn'
  });
}
function showHappyModal(text) {
  return showModal({
    emoji: '🎉',
    title: 'Great job!',
    body: text,
    primary: 'OK',
    primaryCls: 'btn'
  });
}
function showSadModal(text) {
  return showModal({
    emoji: '😢',
    title: 'Oh no...',
    body: text,
    primary: 'OK',
    primaryCls: 'btn'
  });
}
function showDeleteConfirm(text) {
  return showModal({
    emoji: '🗑️',
    title: 'Confirm Delete',
    body: text,
    primary: 'Delete',
    secondary: 'Cancel',
    primaryCls: 'btn danger',
    secondaryCls: 'btn'
  });
}

// Storage
const STORAGE_KEY = 'todo_tasks_v1';

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch(e){ return []; }
}
function saveTasks(tasks) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

// App 
const state = { tasks: loadTasks(), checkInterval:null, checking:false, currentFilter:'all' };

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, function(m){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[m]; });
}

function isSameLocalDate(isoA, dateB = new Date()) {
  if (!isoA) return false;
  const d = new Date(isoA);
  return d.getFullYear() === dateB.getFullYear() &&
         d.getMonth() === dateB.getMonth() &&
         d.getDate() === dateB.getDate();
}

// Update statuses for tasks based on start and deadline
function updateTaskStatuses() {
  const now = Date.now();
  state.tasks.forEach(t => {
    const start = t.startIso ? new Date(t.startIso).getTime() : null;
    const dl = t.deadlineIso ? new Date(t.deadlineIso).getTime() : null;

    // If deadline passed -> overdue 
    if (dl && now >= dl && !t.completed) {
      t.status = 'overdue';
      return;
    }

    // If started and before deadline and not completed -> on_going
    if (start && now >= start && (!dl || now < dl) && !t.completed) {
      t.status = 'on_going';
      return;
    }

    // Default statuses
    if (!t.completed) {
      t.status = 'active';
    } else {
      // keep completed if already completed
      t.status = 'active';
    }
  });
}

// Render function uses state.currentFilter
function render() {
  updateTaskStatuses();
  saveTasks(state.tasks);

  const body = qs('#todoBody');
  body.innerHTML = '';

  const filter = state.currentFilter || 'all';

  const tasksFiltered = state.tasks.filter(t => {
    if (filter === 'all') return true;
    if (filter === 'active') return !t.completed && t.status !== 'overdue' && t.status !== 'on_going';
    if (filter === 'on_going') return t.status === 'on_going' && !t.completed;
    if (filter === 'completed') return t.completed;
    if (filter === 'today') {
      // tasks whose deadline is today
      return t.deadlineIso && isSameLocalDate(t.deadlineIso, new Date());
    }
    if (filter === 'overdue') return t.status === 'overdue';
    return true;
  });

  if (tasksFiltered.length === 0) {
    const tr = document.createElement('tr');
    tr.className = 'empty';
    tr.innerHTML = `<td colspan="5">No task found</td>`;
    body.appendChild(tr);
    return;
  }

  tasksFiltered.forEach(task => {
    const tr = document.createElement('tr');
    const start = task.startIso ? formatDateTime(task.startIso) : '-';
    const deadline = task.deadlineIso ? formatDateTime(task.deadlineIso) : '-';

    // status display
    let statusText = 'Active';
    if (task.status === 'overdue') statusText = 'Overdue';
    else if (task.completed) statusText = 'Completed';
    else if (task.status === 'on_going') statusText = 'Ongoing';
    else statusText = 'Active';

    let badgeClass = (task.status === 'overdue') ? 'overdue' : (task.completed ? 'completed' : (task.status === 'on_going' ? 'on_going' : 'active'));

    tr.innerHTML = `
      <td><div style="font-weight:700">${escapeHtml(task.text)}</div></td>
      <td>${start}</td>
      <td>${deadline}</td>
      <td><span class="badge ${badgeClass}">${statusText}</span></td>
      <td></td>
    `;
    const actionsTd = tr.querySelector('td:last-child');

    // Determine available actions
    if (task.status === 'overdue') {
      // only delete (only tasks not completed become overdue)
      const del = document.createElement('button');
      del.className = 'action-btn delete';
      del.textContent = 'Delete';
      del.onclick = () => onDeleteTask(task.id);
      actionsTd.appendChild(del);
    } else {
      // If task completed keep completed and allow undo+delete
      if (!task.completed) {
        const completeBtn = document.createElement('button');
        completeBtn.className = 'action-btn complete';
        completeBtn.textContent = 'Complete';
        completeBtn.onclick = () => onCompleteTask(task.id);
        actionsTd.appendChild(completeBtn);
      } else {
        const undoBtn = document.createElement('button');
        undoBtn.className = 'action-btn undo';
        undoBtn.textContent = 'Undo';
        undoBtn.onclick = () => onUndoTask(task.id);
        actionsTd.appendChild(undoBtn);
      }
      const del = document.createElement('button');
      del.className = 'action-btn delete';
      del.textContent = 'Delete';
      del.onclick = () => onDeleteTask(task.id);
      actionsTd.appendChild(del);
    }
    body.appendChild(tr);
  });
}

// Actions
function addTaskFromInputs(){
  const text = qs('#taskInput').value.trim();
  if (!text) {
    showModal({emoji:'⚠️', title:'Empty task', body:'Please enter a task description', primary:'OK'});
    return;
  }
  const startDate = qs('#startDate').value;
  const startTime = qs('#startTime').value;
  const deadlineDate = qs('#deadlineDate').value;
  const deadlineTime = qs('#deadlineTime').value;

  // Build ISO strings if provided
  let startIso = null, deadlineIso = null;
  const now = Date.now();

  if (startDate) {
    if (startTime) startIso = new Date(startDate + 'T' + startTime).toISOString();
    else startIso = new Date(startDate + 'T00:00').toISOString();
  } else {
    // if no start provided, use now
    startIso = new Date().toISOString();
  }
  if (deadlineDate) {
    if (deadlineTime) deadlineIso = new Date(deadlineDate + 'T' + deadlineTime).toISOString();
    else deadlineIso = new Date(deadlineDate + 'T23:59').toISOString();
  } else {
    showModal({emoji:'⚠️', title:'Missing deadline', body:'Please pick a deadline date (and optionally time).', primary:'OK'});
    return;
  }

  // Requirement #3: cannot input date/time already in the past
  const startMs = new Date(startIso).getTime();
  const deadlineMs = new Date(deadlineIso).getTime();
  if (startMs < now - 1000) { 
    showModal({emoji:'⚠️', title:'Invalid Start Time', body:'Start date/time cannot be in the past. Please choose a current or future start time.', primary:'OK'});
    return;
  }
  if (deadlineMs < now + 500) {
    showModal({emoji:'⚠️', title:'Invalid Deadline', body:'Deadline date/time cannot be in the past. Please choose a future deadline.', primary:'OK'});
    return;
  }
  if (deadlineMs <= startMs) {
    showModal({emoji:'⚠️', title:'Invalid Deadline', body:'Deadline must be after the start time.', primary:'OK'});
    return;
  }

  // compute initial status: if start has already begun -> on_going, else active
  let initialStatus = 'active';
  if (Date.now() >= startMs && Date.now() < deadlineMs) initialStatus = 'on_going';

  const t = {
    id: uid(),
    text,
    startIso,
    deadlineIso,
    completed: false,
    status: initialStatus, // active / on_going / overdue
    prompted: false
  };

  state.tasks.push(t);
  saveTasks(state.tasks);
  qs('#taskInput').value = '';
  qs('#startDate').value = '';
  qs('#startTime').value = '';
  qs('#deadlineDate').value = '';
  qs('#deadlineTime').value = '';

  render();
}

// Complete/uncomplete/delete handlers
async function onCompleteTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;

  // allow marking completed even if deadline already passed 
  task.completed = true;
  // keep status not overdue
  task.status = 'active';
  saveTasks(state.tasks);
  render();
  showHappyModal('Marked as completed — well done!');
}

function onUndoTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  task.completed = false;
  task.status = 'active';
  saveTasks(state.tasks);
  render();
  showModal({emoji:'↩️', title:'Undo', body:'Task has been set back to active', primary:'OK'});
}

async function onDeleteTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  const { action } = await showDeleteConfirm(`Delete "${task.text}"? This action cannot be undone.`);
  if (action === 'primary') {
    state.tasks = state.tasks.filter(t => t.id !== id);
    saveTasks(state.tasks);
    render();
    showModal({emoji:'🧹', title:'Deleted', body:'Task removed. Fresh start!', primary:'OK'});
  }
}

// Delete all
async function onDeleteAll() {
  if (state.tasks.length === 0) {
    showModal({emoji:'⚪', title:'Nothing to delete', body:'Your todo list is already empty', primary:'OK'});
    return;
  }
  const { action } = await showDeleteConfirm(`Delete ALL tasks (${state.tasks.length})? This cannot be undone.`);
  if (action === 'primary') {
    state.tasks = [];
    saveTasks(state.tasks);
    render();
    showModal({emoji:'🌪️', title:'All cleared', body:'All tasks deleted. Breathe in, breathe out.', primary:'OK'});
  }
}

// Deadline checking & popups
let promptQueue = [];
let prompting = false;

function checkDeadlinesOnce() {
  if (prompting) return;
  const now = Date.now();
  const due = [];
  state.tasks.forEach(t => {
    const dl = t.deadlineIso ? new Date(t.deadlineIso).getTime() : null;
    const start = t.startIso ? new Date(t.startIso).getTime() : null;

    // Update statuses: if passed deadline -> overdue only when not completed
    if (dl && now >= dl && !t.completed) {
      if (t.status !== 'overdue') {
        t.status = 'overdue';
      }
      // If not completed and not prompted -> queue prompt
      if (!t.prompted) {
        due.push(t);
      }
      return;
    }

    // If start has begun but not deadline and not completed -> on_going
    if (start && now >= start && (!dl || now < dl) && !t.completed && t.status !== 'on_going') {
      t.status = 'on_going';
    }
    // If none apply and not completed: active
    if (!t.completed && (!start || now < start) && t.status !== 'active') {
      t.status = 'active';
    }
  });

  if (due.length > 0) {
    promptQueue.push(...due);
    processPromptQueue();
  }
  saveTasks(state.tasks);
}

async function processPromptQueue() {
  if (prompting) return;
  prompting = true;
  while (promptQueue.length > 0) {
    const t = promptQueue.shift();
    // Confirm the task still exists and not completed
    const task = state.tasks.find(x => x.id === t.id);
    if (!task) continue;
    if (task.completed) continue;

    // Ask user
    const { action } = await showQuestionModal(
      'Are you done with this task?',
      `<div style="font-weight:700;margin-bottom:8px">${escapeHtml(task.text)}</div>
       <div style="color:#9fb0e6;font-size:13px">${formatDateTime(task.deadlineIso)} (deadline)</div>`
    );
    if (action === 'primary') {
      // Yes -> mark completed (and keep completed status even if deadline passed)
      task.completed = true;
      task.prompted = true;
      // keep status as active/completed (do not set overdue)
      task.status = 'active';
      saveTasks(state.tasks);
      render();
      await showHappyModal('Nice! Task marked complete. 🎉');
    } else {
      // No -> overdue
      task.completed = false;
      task.status = 'overdue';
      task.prompted = true;
      saveTasks(state.tasks);
      render();
      await showSadModal('This task is now marked as overdue. You can only delete it now.');
    }
  }
  prompting = false;
}

// Periodic check
function startChecking() {
  if (state.checkInterval) clearInterval(state.checkInterval);
  state.checkInterval = setInterval(checkDeadlinesOnce, 3000);
  // also run once immediately
  setTimeout(checkDeadlinesOnce, 700);
}

// Event wiring 
function wire() {
  qs('#addBtn').addEventListener('click', addTaskFromInputs);
  qs('#taskInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addTaskFromInputs(); });
  qs('#deleteAllBtn').addEventListener('click', onDeleteAll);

  // filter dropdown toggle
  const filterToggle = qs('#filterToggleBtn');
  const filterDropdown = qs('#filterDropdown');

  filterToggle.addEventListener('click', (e) => {
    const shown = filterDropdown.getAttribute('aria-hidden') === 'false';
    filterDropdown.setAttribute('aria-hidden', shown ? 'true' : 'false');
  });

  // close dropdown when clicking outside
  document.addEventListener('click', (e) => {
    const wrapper = qs('.filter-wrapper');
    if (!wrapper) return;
    if (!wrapper.contains(e.target)) {
      const dd = qs('#filterDropdown');
      if (dd) dd.setAttribute('aria-hidden', 'true');
    }
  });

  // Setup filter option handlers
  qsa('.filter-option').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const val = btn.getAttribute('data-val');
      state.currentFilter = val;
      // update toggle text briefly 
      qs('#filterToggleBtn').textContent = btn.textContent + ' ▾';
      qs('#filterDropdown').setAttribute('aria-hidden', 'true');
      render();
    });
  });
}

//Init
function init() {
  wire();
  render();
  startChecking();
}

// run
init();
