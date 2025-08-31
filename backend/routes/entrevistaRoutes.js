const express = require('express');
const router = express.Router();
const db = require('../config/db');

// Registrar nueva entrevista
router.post('/entrevistas', (req, res) => {
  const { nombre, correo, telefono, fecha } = req.body;

  if (!nombre || !correo || !telefono || !fecha) {
    return res.status(400).json({ message: 'Faltan campos requeridos' });
  }

  const sql = 'INSERT INTO entrevistas (nombre, correo, telefono, fecha) VALUES (?, ?, ?, ?)';
  db.query(sql, [nombre, correo, telefono, fecha], (err, result) => {
    if (err) {
      console.error('❌ Error al insertar en la base de datos:', err);
      return res.status(500).json({ message: 'Error al registrar la entrevista' });
    }

    console.log('✅ Entrevista registrada:', result);
    res.status(200).json({ message: 'Entrevista registrada correctamente' });
  });
});

// Eliminar entrevista
router.delete('/entrevistas/:id', (req, res) => {
  const { id } = req.params;

  const sql = 'DELETE FROM entrevistas WHERE id = ?';
  db.query(sql, [id], (err, result) => {
    if (err) {
      console.error('❌ Error al eliminar entrevista:', err);
      return res.status(500).json({ message: 'Error al eliminar la entrevista' });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Entrevista no encontrada' });
    }

    console.log('🗑️ Entrevista eliminada con ID:', id);
    res.status(200).json({ message: 'Entrevista eliminada correctamente' });
  });
});

module.exports = router;
