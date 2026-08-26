const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const db = new sqlite3.Database(path.join(__dirname, 'inventaris.db'));

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- database ----------
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS spullen (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      officiele_naam TEXT,
      eigen_naam TEXT,
      categorie TEXT,
      aantal INTEGER NOT NULL DEFAULT 0,
      link TEXT
    )
  `);

  // Migratie voor bestaande databases zonder 'link' kolom
  db.run(`ALTER TABLE spullen ADD COLUMN link TEXT`, () => {
    // Genegeerd als de kolom al bestaat
  });
});

// ---------- helpers ----------
function schoon(waarde) {
  return typeof waarde === 'string' ? waarde.trim() : waarde;
}

// ---------- routes ----------

// Zoeken
app.get('/api/zoeken', (req, res) => {
  const zoekterm = `%${(req.query.q || '').trim()}%`;
  const sql = `
    SELECT * FROM spullen
    WHERE officiele_naam LIKE ?
       OR eigen_naam LIKE ?
       OR categorie LIKE ?
    ORDER BY id DESC
  `;
  db.all(sql, [zoekterm, zoekterm, zoekterm], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Kon niet zoeken in de inventaris.' });
    res.json(rows);
  });
});

// Item toevoegen
app.post('/api/toevoegen', (req, res) => {
  const officiele_naam = schoon(req.body.officiele_naam) || '';
  const eigen_naam = schoon(req.body.eigen_naam) || '';
  const categorie = schoon(req.body.categorie) || '';
  const link = schoon(req.body.link) || '';
  let aantal = parseInt(req.body.aantal, 10);
  if (Number.isNaN(aantal) || aantal < 0) aantal = 0;

  if (!officiele_naam && !eigen_naam) {
    return res.status(400).json({ error: 'Vul minstens een officiële naam of een bijnaam in.' });
  }

  const sql = `INSERT INTO spullen (officiele_naam, eigen_naam, categorie, aantal, link) VALUES (?, ?, ?, ?, ?)`;
  db.run(sql, [officiele_naam, eigen_naam, categorie, aantal, link], function (err) {
    if (err) return res.status(500).json({ error: 'Kon het item niet opslaan.' });
    res.status(201).json({ id: this.lastID });
  });
});

// Voorraad ophogen/verlagen (voor de +/- knoppen)
app.patch('/api/aantal/:id', (req, res) => {
  const id = req.params.id;
  const delta = parseInt(req.body.delta, 10);
  if (Number.isNaN(delta)) {
    return res.status(400).json({ error: 'Ongeldige aanpassing.' });
  }

  db.get(`SELECT aantal FROM spullen WHERE id = ?`, [id], (err, row) => {
    if (err) return res.status(500).json({ error: 'Kon voorraad niet ophalen.' });
    if (!row) return res.status(404).json({ error: 'Item niet gevonden.' });

    const nieuwAantal = Math.max(0, row.aantal + delta);
    db.run(`UPDATE spullen SET aantal = ? WHERE id = ?`, [nieuwAantal, id], (err2) => {
      if (err2) return res.status(500).json({ error: 'Kon voorraad niet bijwerken.' });
      res.json({ id: Number(id), aantal: nieuwAantal });
    });
  });
});

// Item verwijderen
app.delete('/api/verwijderen/:id', (req, res) => {
  const id = req.params.id;
  db.run(`DELETE FROM spullen WHERE id = ?`, [id], function (err) {
    if (err) return res.status(500).json({ error: 'Kon het item niet verwijderen.' });
    if (this.changes === 0) return res.status(404).json({ error: 'Item niet gevonden.' });
    res.json({ message: 'Item verwijderd' });
  });
});

// 404 voor onbekende API-routes
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Onbekende route.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server draait op http://localhost:${PORT}`);
});

process.on('SIGINT', () => {
  db.close(() => process.exit(0));
});