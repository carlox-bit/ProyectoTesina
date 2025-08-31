const bcrypt = require('bcrypt');
const db = require('./config/db');

const email = 'carlos@empresa.com';
const nuevaPasswordPlano = 'carlos123';

async function actualizarPassword() {
  try {
    const hashed = await bcrypt.hash(nuevaPasswordPlano, 10);

    const query = 'UPDATE administradores SET password = ? WHERE email = ?';
    db.query(query, [hashed, email], (err, result) => {
      if (err) {
        console.error('❌ Error al actualizar la contraseña:', err);
      } else {
        console.log('✅ Contraseña actualizada correctamente para:', email);
      }
      process.exit();
    });
  } catch (err) {
    console.error('❌ Error al hashear la contraseña:', err);
    process.exit();
  }
}

actualizarPassword();
