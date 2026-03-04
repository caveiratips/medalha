const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const exceljs = require('exceljs');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');

const app = express();
const port = 3000;
const DB_PATH = './medalhas.db';

app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// Initialize Database
const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) console.error('Error opening database', err);
    console.log('Connected to SQLite');
});

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS policiais (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        matricula TEXT UNIQUE,
        nome TEXT,
        posto_grad TEXT,
        sub_unidade TEXT
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS respostas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        policial_id INTEGER,
        tempo_servico TEXT,
        medalhas_recebidas TEXT,
        medalhas_concedidas TEXT,
        medalhas_faltando TEXT,
        data_cadastro DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(policial_id) REFERENCES policiais(id)
    )`);
});

// Import Excel Data
async function importExcel() {
    const filePath = './efetivo.xlsx';
    if (!fs.existsSync(filePath)) {
        console.log('efetivo.xlsx não encontrado.');
        return;
    }

    const workbook = new exceljs.Workbook();
    await workbook.xlsx.readFile(filePath);
    const worksheet = workbook.getWorksheet(1);

    const db_data = [];
    worksheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return; // Skip header
        // Columns: 'POSTO / GRAD', 'MAT', 'NOME COMPLETO', 'SUB UNIDADE'
        db_data.push([
            row.getCell(1).text, // POSTO / GRAD
            row.getCell(2).text, // MAT
            row.getCell(3).text, // NOME COMPLETO
            row.getCell(4).text  // SUB UNIDADE
        ]);
    });

    const stmt = db.prepare("INSERT OR IGNORE INTO policiais (posto_grad, matricula, nome, sub_unidade) VALUES (?, ?, ?, ?)");
    db_data.forEach(p => stmt.run(p));
    stmt.finalize();
    console.log(`Importação concluída: ${db_data.length} registros processados.`);
}

importExcel();

// API Endpoints
app.get('/api/busca', (req, res) => {
    const matricula = req.query.matricula;
    const sql = `
        SELECT 
            p.id, p.matricula, p.nome, p.posto_grad, p.sub_unidade, 
            r.id as resposta_id, r.tempo_servico, r.medalhas_recebidas, r.medalhas_concedidas, r.medalhas_faltando
        FROM policiais p
        LEFT JOIN respostas r ON p.id = r.policial_id
        WHERE p.matricula LIKE ? 
        ORDER BY (CASE WHEN p.matricula = ? THEN 0 ELSE 1 END), p.matricula
        LIMIT 5`;
    db.all(sql, [`%${matricula}%`, matricula], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/responder', (req, res) => {
    const { policial_id, tempo_servico, medalhas_recebidas, medalhas_concedidas, medalhas_faltando } = req.body;

    // Verifica se já existe uma resposta
    db.get("SELECT id FROM respostas WHERE policial_id = ?", [policial_id], (err, row) => {
        if (err) return res.status(500).json({ error: err.message });

        if (row) {
            // Se já existe, atualiza (UPDATE)
            const sql = `UPDATE respostas SET tempo_servico = ?, medalhas_recebidas = ?, medalhas_concedidas = ?, medalhas_faltando = ?, data_cadastro = CURRENT_TIMESTAMP WHERE policial_id = ?`;
            db.run(sql, [tempo_servico, medalhas_recebidas, medalhas_concedidas, medalhas_faltando, policial_id], function (err) {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ success: true, updated: true });
            });
        } else {
            // Se não existe, insere (INSERT)
            const sql = `INSERT INTO respostas (policial_id, tempo_servico, medalhas_recebidas, medalhas_concedidas, medalhas_faltando) VALUES (?, ?, ?, ?, ?)`;
            db.run(sql, [policial_id, tempo_servico, medalhas_recebidas, medalhas_concedidas, medalhas_faltando], function (err) {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ success: true, id: this.lastID });
            });
        }
    });
});

app.get('/api/monitoramento', (req, res) => {
    const sql = `
        SELECT r.*, p.nome, p.matricula, p.posto_grad 
        FROM respostas r 
        JOIN policiais p ON r.policial_id = p.id 
        ORDER BY r.data_cadastro DESC`;
    db.all(sql, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.listen(port, () => {
    console.log(`Servidor rodando em http://localhost:${port}`);
});
