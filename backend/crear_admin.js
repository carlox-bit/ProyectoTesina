const bcrypt = require('bcrypt');
const db = require('./config/db'); // Ajusta si tu archivo está en otro lugar

const email = 'carlos@empresa.com';
const passwordPlano = 'carlos123';
const nombre = 'Carlos';
const rol = 'admin';

async function crearAdmin() {
  try {
    const hashedPassword = await bcrypt.hash(passwordPlano, 10);

    const query = `
      INSERT INTO administradores (nombre, email, password, rol)
      VALUES (?, ?, ?, ?)
    `;

    db.query(query, [nombre, email, hashedPassword, rol], (err, result) => {
      if (err) {
        console.error('❌ Error al insertar el administrador:', err);
      } else {
        console.log('✅ Administrador creado correctamente con ID:', result.insertId);
      }
      process.exit(); // Finalizar script
    });
  } catch (err) {
    console.error('❌ Error al hashear la contraseña:', err);
    process.exit();
  }
}

crearAdmin();
