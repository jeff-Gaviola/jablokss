// server.js
const express = require('express');
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const cors    = require('cors');

const app = express();
const PORT = 3000;
const SECRET_KEY = 'your-very-secure-secret'; // In production, use environment variables!

// Enable CORS for frontend (e.g., Live Server on port 5500)
app.use(cors({
  origin: ['http://127.0.0.1:5500', 'http://localhost:5500'] // Adjust based on your frontend URL
}));

// Middleware to parse JSON
app.use(express.json());

// ─────────────────────────────────────────────
//  In-memory "database" (replace with MySQL later)
// ─────────────────────────────────────────────
let users = [
  { id: 1, firstName: 'Admin', lastName: 'User', email: 'admin@example.com', password: '$2a$10$...', role: 'admin', verified: true },
  { id: 2, firstName: 'Alice', lastName: 'Smith', email: 'alice@example.com', password: '$2a$10$...', role: 'user',  verified: true },
];

let departments = [
  { id: 'dept-1', name: 'Engineering',     description: 'Software engineering and product development.' },
  { id: 'dept-2', name: 'Human Resources', description: 'People operations, hiring, and culture.' },
];

let employees = [];
let requests  = [];

// Pre-hash known passwords for demo
if (!users[0].password.includes('$2a$')) {
  users[0].password = bcrypt.hashSync('Password123!', 10);
  users[1].password = bcrypt.hashSync('user123', 10);
}

// ─────────────────────────────────────────────
//  AUTH ROUTES
// ─────────────────────────────────────────────

// POST /api/register
app.post('/api/register', async (req, res) => {
  const { firstName, lastName, email, password } = req.body;

  if (!firstName || !lastName || !email || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const existing = users.find(u => u.email === email.toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'An account with that email already exists' });
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const newUser = {
    id:         users.length + 1,
    firstName,
    lastName,
    email:      email.toLowerCase(),
    password:   hashedPassword,
    role:       'user',
    verified:   false,
    joinedDate: new Date().toISOString().split('T')[0],
  };
  users.push(newUser);

  res.status(201).json({ message: 'User registered successfully', email: newUser.email });
});

// POST /api/verify-email  (simulate verification)
app.post('/api/verify-email', (req, res) => {
  const { email } = req.body;
  const user = users.find(u => u.email === email.toLowerCase());
  if (!user) return res.status(404).json({ error: 'User not found' });
  user.verified = true;
  res.json({ message: 'Email verified successfully' });
});

// POST /api/login
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;

  const user = users.find(u => u.email === email.toLowerCase());
  if (!user || !await bcrypt.compare(password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  if (!user.verified) {
    return res.status(403).json({ error: 'Email not verified' });
  }

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role, firstName: user.firstName, lastName: user.lastName },
    SECRET_KEY,
    { expiresIn: '1h' }
  );

  res.json({
    token,
    user: { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role, verified: user.verified }
  });
});

// GET /api/profile  (protected)
app.get('/api/profile', authenticateToken, (req, res) => {
  const user = users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const { password, ...safeUser } = user;
  res.json({ user: safeUser });
});

// PUT /api/profile  (protected — edit profile)
app.put('/api/profile', authenticateToken, async (req, res) => {
  const { firstName, lastName, email, password } = req.body;
  const user = users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (!firstName || !lastName || !email) {
    return res.status(400).json({ error: 'First name, last name and email are required' });
  }

  const conflict = users.find(u => u.email === email.toLowerCase() && u.id !== user.id);
  if (conflict) return res.status(409).json({ error: 'Email already in use' });

  user.firstName = firstName;
  user.lastName  = lastName;
  user.email     = email.toLowerCase();
  if (password) {
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
    user.password = await bcrypt.hash(password, 10);
  }

  const { password: _, ...safeUser } = user;
  res.json({ message: 'Profile updated', user: safeUser });
});

// ─────────────────────────────────────────────
//  ACCOUNTS ROUTES  (admin only)
// ─────────────────────────────────────────────

// GET /api/accounts
app.get('/api/accounts', authenticateToken, authorizeRole('admin'), (req, res) => {
  const safe = users.map(({ password, ...u }) => u);
  res.json(safe);
});

// POST /api/accounts
app.post('/api/accounts', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const { firstName, lastName, email, password, role, verified } = req.body;
  if (!firstName || !lastName || !email || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (users.find(u => u.email === email.toLowerCase())) {
    return res.status(409).json({ error: 'Email already in use' });
  }
  const newUser = {
    id: users.length + 1,
    firstName, lastName,
    email:      email.toLowerCase(),
    password:   await bcrypt.hash(password, 10),
    role:       role || 'user',
    verified:   verified || false,
    joinedDate: new Date().toISOString().split('T')[0],
  };
  users.push(newUser);
  const { password: _, ...safeUser } = newUser;
  res.status(201).json(safeUser);
});

// PUT /api/accounts/:email
app.put('/api/accounts/:email', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const user = users.find(u => u.email === req.params.email.toLowerCase());
  if (!user) return res.status(404).json({ error: 'Account not found' });

  const { firstName, lastName, email, password, role, verified } = req.body;
  if (email && email !== user.email && users.find(u => u.email === email.toLowerCase())) {
    return res.status(409).json({ error: 'Email already in use' });
  }

  user.firstName = firstName || user.firstName;
  user.lastName  = lastName  || user.lastName;
  user.email     = email     ? email.toLowerCase() : user.email;
  user.role      = role      || user.role;
  user.verified  = verified  !== undefined ? verified : user.verified;
  if (password && password.length >= 6) user.password = await bcrypt.hash(password, 10);

  const { password: _, ...safeUser } = user;
  res.json(safeUser);
});

// DELETE /api/accounts/:email
app.delete('/api/accounts/:email', authenticateToken, authorizeRole('admin'), (req, res) => {
  const idx = users.findIndex(u => u.email === req.params.email.toLowerCase());
  if (idx === -1) return res.status(404).json({ error: 'Account not found' });
  users.splice(idx, 1);
  res.json({ message: 'Account deleted' });
});

// ─────────────────────────────────────────────
//  DEPARTMENTS ROUTES  (admin only)
// ─────────────────────────────────────────────

app.get('/api/departments', authenticateToken, (req, res) => {
  res.json(departments);
});

app.post('/api/departments', authenticateToken, authorizeRole('admin'), (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ error: 'Department name is required' });
  const dept = { id: 'dept-' + Date.now(), name, description: description || '' };
  departments.push(dept);
  res.status(201).json(dept);
});

app.put('/api/departments/:id', authenticateToken, authorizeRole('admin'), (req, res) => {
  const dept = departments.find(d => d.id === req.params.id);
  if (!dept) return res.status(404).json({ error: 'Department not found' });
  dept.name        = req.body.name        || dept.name;
  dept.description = req.body.description !== undefined ? req.body.description : dept.description;
  res.json(dept);
});

app.delete('/api/departments/:id', authenticateToken, authorizeRole('admin'), (req, res) => {
  const idx = departments.findIndex(d => d.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Department not found' });
  departments.splice(idx, 1);
  res.json({ message: 'Department deleted' });
});

// ─────────────────────────────────────────────
//  EMPLOYEES ROUTES  (admin only)
// ─────────────────────────────────────────────

app.get('/api/employees', authenticateToken, authorizeRole('admin'), (req, res) => {
  res.json(employees);
});

app.post('/api/employees', authenticateToken, authorizeRole('admin'), (req, res) => {
  const { employeeId, email, position, deptId, hireDate } = req.body;
  if (!employeeId || !email || !position || !deptId) {
    return res.status(400).json({ error: 'Employee ID, email, position, and department are required' });
  }
  if (!users.find(u => u.email === email.toLowerCase())) {
    return res.status(404).json({ error: 'No account found with that email' });
  }
  const emp = { employeeId, email: email.toLowerCase(), position, deptId, hireDate: hireDate || '' };
  employees.push(emp);
  res.status(201).json(emp);
});

app.put('/api/employees/:employeeId', authenticateToken, authorizeRole('admin'), (req, res) => {
  const idx = employees.findIndex(e => e.employeeId === req.params.employeeId);
  if (idx === -1) return res.status(404).json({ error: 'Employee not found' });
  employees[idx] = { ...employees[idx], ...req.body };
  res.json(employees[idx]);
});

app.delete('/api/employees/:employeeId', authenticateToken, authorizeRole('admin'), (req, res) => {
  const idx = employees.findIndex(e => e.employeeId === req.params.employeeId);
  if (idx === -1) return res.status(404).json({ error: 'Employee not found' });
  employees.splice(idx, 1);
  res.json({ message: 'Employee deleted' });
});

// ─────────────────────────────────────────────
//  REQUESTS ROUTES
// ─────────────────────────────────────────────

app.get('/api/requests', authenticateToken, (req, res) => {
  const mine = requests.filter(r => r.employeeEmail === req.user.email);
  res.json(mine);
});

app.post('/api/requests', authenticateToken, (req, res) => {
  const { type, items } = req.body;
  if (!type || !items || !items.length) {
    return res.status(400).json({ error: 'Type and items are required' });
  }
  const newReq = {
    id:            requests.length + 1,
    type, items,
    status:        'Pending',
    date:          new Date().toLocaleDateString(),
    employeeEmail: req.user.email,
  };
  requests.push(newReq);
  res.status(201).json(newReq);
});

// ─────────────────────────────────────────────
//  MIDDLEWARE
// ─────────────────────────────────────────────

// Token authentication
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, SECRET_KEY, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

// Role authorization
function authorizeRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) {
      return res.status(403).json({ error: 'Access denied: insufficient permissions' });
    }
    next();
  };
}

// ─────────────────────────────────────────────
//  Start server
// ─────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`✅ Backend running on http://localhost:${PORT}`);
  console.log(`🔐 Try logging in with:`);
  console.log(`   - Admin: email=admin@example.com, password=Password123!`);
  console.log(`   - User:  email=alice@example.com, password=user123`);
});