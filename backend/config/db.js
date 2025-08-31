// backend/config/db.js - VERSIÓN CORREGIDA
const mysql = require('mysql2');

const connection = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'entrevista',
  charset: 'utf8mb4', // Añadido para soporte completo UTF-8
  timezone: '-06:00'  // Añadido para manejo consistente de fechas
});

// Verificar conexión
connection.connect((err) => {
  if (err) {
    console.error('❌ Error al conectar con la base de datos:', err.message);
    process.exit(1); // Salir si no hay conexión
  }
  console.log('✅ Conectado a la base de datos sistema_entrevistas');
  console.log(`📍 Host: ${connection.config.host}`);
  console.log(`🗄️ Database: ${connection.config.database}`);
});

// Manejar desconexiones
connection.on('error', (err) => {
  console.error('❌ Error de conexión a la base de datos:', err);
  if (err.code === 'PROTOCOL_CONNECTION_LOST') {
    console.log('🔄 Reintentando conexión...');
    // Aquí podrías implementar lógica de reconexión
  } else {
    throw err;
  }
});

module.exports = connection;