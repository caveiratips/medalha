const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./medalhas.db');

db.run("DELETE FROM respostas;", (err) => {
    if (err) {
        console.error("Erro ao deletar registros:", err.message);
    } else {
        console.log("Banco de dados limpo novamente com sucesso.");
    }
    db.close();
});
