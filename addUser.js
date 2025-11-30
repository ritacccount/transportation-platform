const mysql = require('mysql2');
const bcrypt = require('bcryptjs');

const connection = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: 'Trikruandskaikru1', // MySQL password
  database: 'bambi_db'
});

const username = 'testuser';
const password = 'testpass';
const role = 'admin';

bcrypt.hash(password, 10, (err, hash) => {
  if (err) throw err;
  connection.query(
    'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)',
    [username, hash, role],
    (err, results) => {
      if (err) throw err;
      console.log('User added!');
      connection.end();
    }
  );
});