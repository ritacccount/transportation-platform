const express = require('express');
const mysql = require('mysql2');
const session = require('express-session');
const passport = require('passport'); //passport is a tool that makes logging in easy
const LocalStrategy = require('passport-local').Strategy; //check username and password against users table
const bcrypt = require('bcryptjs');
const cors = require('cors');

const app = express();
const port = 3001;

app.use(cors({
  origin: 'http://localhost:3000', //my forntend URL
  credentials: true
}));

const connection = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: 'Trikruandskaikru1', //The MySQL password 
  database: 'bambi_db'
});

connection.connect((err) => {
  if (err) throw err;
  console.log('Connected to MySQL');
});

app.use(express.json()); // Add this to parse JSON requests
app.use(session({
  secret: 'dee-medical', //like a password fore each login session 
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false } // Use 'true' when on https later
}));

app.use(passport.initialize());
app.use(passport.session());

passport.use(new LocalStrategy(
  (username, password, done) => {
    connection.query('SELECT * FROM users WHERE username = ?', [username], (err, results) => {
      if (err) return done(err);
      if (results.length === 0) return done(null, false, { message: 'Incorrect username.' });

      const user = results[0];
      //makes sure the password matches the scrambled version in the database
      bcrypt.compare(password, user.password_hash, (err, isMatch) => {
        if (err) return done(err);
        if (isMatch) {
          return done(null, user);
        } else {
          return done(null, false, { message: 'Incorrect password.' });
        }
      });
    });
  }
));

//serializeUser and deserializeUser help the server remember who’s logged in by storing their id
passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser((id, done) => {
  connection.query('SELECT * FROM users WHERE id = ?', [id], (err, results) => {
    if (err) return done(err);
    done(null, results[0]);
  });
});

app.get('/', (req, res) => {
  res.send('Hello World! This is a test part 2.');
});

app.post('/login',
  passport.authenticate('local'),
  (req, res) => {
    res.json({ message: 'Logged in successfully', user: req.user });
  }
);

//added a callback function for the logout route
app.post('/logout', (req, res) => {
  req.logout((err) => {
    if (err) {
      return res.status(500).json({ error: 'Logout failed' });
    }
    res.json({ message: 'Logout successful' });
  });
});

function isAdmin(req, res, next) {
  if (req.isAuthenticated() && req.user.role === 'admin') {
    return next();
  }
  res.status(403).json({ message: 'Access denied' });
}

function isOwner(req, res, next) {
  if (req.isAuthenticated() && req.user.role === 'owner') {
    return next();
  }
  res.status(403).json({ message: 'Access denied' });
}

function isDriver(req, res, next) {
  if (req.isAuthenticated() && req.user.role === 'driver') {
    return next();
  }
  res.status(403).json({ message: 'Access denied' });
}

function isAuthenticated(req, res, next) {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ message: 'Please log in' });
}

// Client routes
//returns all clients, only admin and owner can access
app.get('/api/clients', isAuthenticated, (req, res) => {
  if (req.user.role === 'admin' || req.user.role === 'owner') {
    connection.query('SELECT * FROM clients', (err, results) => {
      if (err) return res.status(500).json({ message: 'Database error' });
      res.json(results);
    });
  } else {
    res.status(403).json({ message: 'Access denied' });
  }
});

//add new clients with the required info (name, no., weight, etc)
app.post('/api/clients', isAuthenticated, (req, res) => {
  if (req.user.role === 'admin' || req.user.role === 'owner') {
    const { name, phone_number, weight, gender } = req.body;
    connection.query(
      'INSERT INTO clients (name, phone_number, weight, gender) VALUES (?, ?, ?, ?)',
      [name, phone_number, weight, gender],
      (err, results) => {
        if (err) return res.status(500).json({ message: 'Database error' });
        res.json({ message: 'Client added', id: results.insertId });
      }
    );
  } else {
    res.status(403).json({ message: 'Access denied' });
  }
});

// Trip routes
app.get('/api/trips', isAuthenticated, (req, res) => {
  let query = `
    SELECT t.*, u.username AS driver_name, c.name AS client_name, s.name AS service_name, s.fixed_price
    FROM trips t
    JOIN users u ON t.driver_id = u.id
    JOIN clients c ON t.client_id = c.id
    JOIN services s ON t.service_id = s.id
  `;
  let params = [];

  //This is what is displayed to the drivers only
  if (req.user.role === 'driver') {
    query += ' WHERE t.driver_id = ?';
    params.push(req.user.id);
  }

  connection.query(query, params, (err, results) => {
    if (err) return res.status(500).json({ message: 'Database error' });
    //calculate price for each trip!!
    const tripsWithPrice = results.map(trip => ({
      ...trip,
      price: (trip.miles * 1) + trip.fixed_price
    }));
    res.json(tripsWithPrice);
  });
});

//add new trip for admins and owner
app.post('/api/trips', isAuthenticated, (req, res) => {
  if (req.user.role === 'admin' || req.user.role === 'owner') {
    const {
      driver_id,
      client_id,
      service_id,
      pickup_address,
      dropoff_address,
      appointment_id,
      pickup_time,
      dropoff_time,
      miles
    } = req.body;

    connection.query(
      'INSERT INTO trips (driver_id, client_id, service_id, pickup_address, dropoff_address, appointment_id, pickup_time, dropoff_time, miles) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [driver_id, client_id, service_id, pickup_address, dropoff_address, appointment_id, pickup_time, dropoff_time, miles],
      (err, results) => {
        if (err) return res.status(500).json({ message: 'Database error' });
        res.json({ message: 'Trip added', id: results.insertId });
      }
    );
  } else {
    res.status(403).json({ message: 'Access denied' });
  }
});

// Daily earnings (for admins and owners)
app.get('/api/earnings/:date', isAuthenticated, (req, res) => {
  if (req.user.role === 'admin' || req.user.role === 'owner') {
    const date = req.params.date;
    connection.query(
      `
      SELECT t.miles, s.fixed_price
      FROM trips t
      JOIN services s ON t.service_id = s.id
      WHERE DATE(t.pickup_time) = ?
      `,
      [date],
      (err, results) => {
        if (err) return res.status(500).json({ message: 'Database error' });
        const totalEarnings = results.reduce((sum, trip) => sum + (trip.miles * 1 + trip.fixed_price), 0);
        res.json({ date, totalEarnings });
      }
    );
  } else {
    res.status(403).json({ message: 'Access denied' });
  }
});

// Placeholder for Bambi API
app.post('/api/sync-bambi', isAuthenticated, isAdmin, (req, res) => {
  //simulate adding a trip, will be called Bambi API in the future
  const sampleTrip = {
    driver_id: 1,//replace with real driver ID
    client_id: 1,//replace with real client ID
    service_id: 1, // replace with real service ID
    pickup_address: '123 Main St',
    dropoff_address: '456 Oak St',
    appointment_id: 'ABC123',
    pickup_time: '2025-07-29 10:00:00',
    dropoff_time: '2025-07-29 10:30:00',
    miles: 5
  };

  connection.query(
    'INSERT INTO trips (driver_id, client_id, service_id, pickup_address, dropoff_address, appointment_id, pickup_time, dropoff_time, miles) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      sampleTrip.driver_id,
      sampleTrip.client_id,
      sampleTrip.service_id,
      sampleTrip.pickup_address,
      sampleTrip.dropoff_address,
      sampleTrip.appointment_id,
      sampleTrip.pickup_time,
      sampleTrip.dropoff_time,
      sampleTrip.miles
    ],
    (err, results) => {
      if (err) return res.status(500).json({ message: 'Database error' });
      res.json({ message: 'Bambi data synced', id: results.insertId });
    }
  );
});

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
