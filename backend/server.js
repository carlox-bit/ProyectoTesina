const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const session = require('express-session');
const bcrypt = require('bcrypt');
const methodOverride = require('method-override');
const multer = require('multer');
const cors = require('cors');
const XLSX = require('xlsx'); // Para exportar Excel
const db = require('./config/db');
const entrevistaRoutes = require('./routes/entrevistaRoutes');


const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ========================================
// CONFIGURACIÓN DE MIDDLEWARE (ORDENADO)
// ========================================

// Configurar motor de plantillas EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware para parsing de datos
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(bodyParser.urlencoded({ extended: true }));

// CORS
app.use(cors());

// Method Override para HTTP verbs
app.use(methodOverride('_method'));

// Configuración de sesiones
app.use(session({
  secret: process.env.SESSION_SECRET || 'secreto_super_seguro', // ⚠️ Usar variable de entorno
  resave: false,
  saveUninitialized: false, // Cambiado a false por seguridad
  cookie: { 
    secure: process.env.NODE_ENV === 'production', // true en producción
    maxAge: 24 * 60 * 60 * 1000 // 24 horas
  }
}));

// Archivos estáticos
app.use(express.static(path.join(__dirname, 'frontend')));
app.use('/assets', express.static(path.join(__dirname, 'frontend/assets')));
app.use('/css', express.static(path.join(__dirname, 'frontend/css')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Configuración de multer para subida de archivos (ÚNICA CONFIGURACIÓN)
const upload = multer({ 
  dest: 'uploads/',
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB máximo
  },
  fileFilter: (req, file, cb) => {
    // Solo permitir PDFs y documentos
    const allowedTypes = /pdf|doc|docx/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error('Solo se permiten archivos PDF'));
    }
  }
});

// Ruta para visualizar CV
app.get('/ver-cv/:filename', (req, res) => {
  const filename = req.params.filename;
  const filePath = path.join(__dirname, 'uploads', filename);

  // Validar que el archivo existe
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'application/pdf'); 
    res.sendFile(filePath);
  } else {
    res.status(404).send('CV no encontrado');
  }
});

// ========================================
// MIDDLEWARE DE AUTENTICACIÓN
// ========================================

const requireAuth = (req, res, next) => {
  if (!req.session.user) {
    return res.redirect('/login');
  }
  next();
};

// ========================================
// RUTAS PRINCIPALES
// ========================================

// Ruta principal
app.get('/', (req, res) => {
  if (req.session.user) {
    return res.redirect('/dashboard');
  }
  res.sendFile(path.join(__dirname, '../frontend/html/index.html'));
});

// Rutas para páginas estáticas
app.get('/registro-medio-tiempo', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend/html/registro_medio_tiempo.html'));
});

app.get('/registro-tiempo-completo', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend/html/registro_tiempo_completo.html'));
});

app.get('/registro-exitoso', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/html/registro_exitoso.html'));
});

// ========================================
// RUTAS DE AUTENTICACIÓN
// ========================================

// Mostrar formulario de login
app.get('/login', (req, res) => {
  if (req.session.user) {
    return res.redirect('/dashboard');
  }
  res.render('login', { error: null });
});

// Procesar login
app.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.render('login', { error: 'Email y contraseña son requeridos' });
  }

  try {
    const query = 'SELECT * FROM administradores WHERE email = ? AND activo = 1 ';
    
    db.query(query, [email], async (err, results) => {
      if (err) {
        console.error('❌ Error al consultar la base de datos:', err);
        return res.render('login', { error: 'Error interno del servidor' });
      }

      if (results.length === 0) {
        return res.render('login', { error: 'Correo o contraseña inválidos' });
      }

      const user = results[0];

      try {
        const validPassword = await bcrypt.compare(password, user.password);

        if (!validPassword) {
          return res.render('login', { error: 'Correo o contraseña inválidos' });
        }

        // Autenticación exitosa
        req.session.user = {
          id: user.id,
          nombre: user.nombre,
          rol: user.rol
        };

        console.log(`✅ Login exitoso: ${user.nombre}`);
        res.redirect('/dashboard');

      } catch (compareError) {
        console.error('❌ Error al comparar contraseñas:', compareError);
        res.render('login', { error: 'Error al verificar la contraseña' });
      }
    });
  } catch (error) {
    console.error('❌ Error en login:', error);
    res.render('login', { error: 'Error interno del servidor' });
  }
});

// Dashboard protegido
app.get('/dashboard', requireAuth, (req, res) => {
  res.render('dashboard', {
    nombre: req.session.user.nombre,
    rol: req.session.user.rol,
    user: req.session.user
  });
});

// Cerrar sesión
app.get('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('❌ Error al cerrar sesión:', err);
    }
    res.redirect('/login');
  });
});

// ========================================
// RUTAS PARA REGISTRAR ENTREVISTAS
// ========================================

// Función auxiliar para manejar errores en registro
const handleRegistrationError = (res, error) => {
  console.error('❌ Error al registrar entrevista:', error);
  res.status(500).send(`
    <html>
      <body style="font-family: Arial; text-align: center; padding: 50px;">
        <h2 style="color: #e74c3c;">Error al registrar entrevista</h2>
        <p>Ha ocurrido un error. Por favor, intenta nuevamente.</p>
        <a href="/" style="background: #3498db; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Volver al inicio</a>
      </body>
    </html>
  `);
};

// Registrar entrevista - Tiempo Completo
app.post('/registrar-entrevista-completo', upload.single('cv'), async (req, res) => {
  const { nombre, correo, telefono, direccion, fecha, hora } = req.body;
  const archivo_cv = req.file ? req.file.filename : null;
  
  // Validaciones
  if (!nombre || !correo || !telefono || !fecha || !hora) {
    return res.status(400).json({
      success: false,
      message: 'Todos los campos son requeridos'
    });
  }
  
  try {
    // INSERTAR DIRECTAMENTE EN ENTREVISTAS (sin crear usuario primero)
    const query = `
      INSERT INTO entrevistas (
        nombre, correo, telefono, direccion, tipo_contrato, archivo_cv,
        fecha, hora, estatus, resultado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', 'sin_definir')
    `;
    
    await db.promise().query(query, [
      nombre, correo, telefono, direccion, 'tiempo_completo', archivo_cv,
      fecha, hora
    ]);
    
    console.log(`✅ Entrevista registrada: ${nombre} - Tiempo Completo`);
    
    // ✅ CAMBIO: Respuesta JSON en lugar de redirect
    res.json({
      success: true,
      message: 'Entrevista registrada exitosamente'
    });
    
  } catch (error) {
    console.error('❌ Error al registrar entrevista:', error);
    res.status(500).json({
      success: false,
      message: 'Error al registrar entrevista. Por favor, intenta nuevamente.'
    });
  }
});

// Registrar entrevista - Medio Tiempo
app.post('/registrar-entrevista-medio', upload.single('cv'), async (req, res) => {
  const { nombre, correo, telefono, direccion, fecha, hora } = req.body;
  const archivo_cv = req.file ? req.file.filename : null;
  
  // Validaciones
  if (!nombre || !correo || !telefono || !fecha || !hora) {
    return res.status(400).json({
      success: false,
      message: 'Todos los campos son requeridos'
    });
  }
  
  try {
    // INSERTAR DIRECTAMENTE EN ENTREVISTAS
    const query = `
      INSERT INTO entrevistas (
        nombre, correo, telefono, direccion, tipo_contrato, archivo_cv,
        fecha, hora, estatus, resultado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', 'sin_definir')
    `;
    
    await db.promise().query(query, [
      nombre, correo, telefono, direccion, 'medio_tiempo', archivo_cv,
      fecha, hora
    ]);
    
    console.log(`✅ Entrevista registrada: ${nombre} - Medio Tiempo`);
    
    // ✅ CAMBIO: Respuesta JSON en lugar de redirect
    res.json({
      success: true,
      message: 'Entrevista registrada exitosamente'
    });
    
  } catch (error) {
    console.error('❌ Error al registrar entrevista:', error);
    res.status(500).json({
      success: false,
      message: 'Error al registrar entrevista. Por favor, intenta nuevamente.'
    });
  }
});

// ========================================
// RUTAS DE VISUALIZACIÓN - CANDIDATOS
// ========================================

// Vista de candidatos
app.get('/admin/candidatos', requireAuth, (req, res) => {
  const query = `
    SELECT 
      u.id,
      u.nombre,
      u.correo,
      u.telefono,
      u.direccion,
      u.tipo_contrato,
      u.fecha_registro,
      u.archivo_cv,
      e.fecha as fecha_entrevista,
      e.hora as hora_entrevista,
      e.estatus
    FROM usuarios u 
    INNER JOIN entrevistas e ON u.id = e.usuario_id 
    WHERE e.estatus = 'pendiente'
    ORDER BY e.fecha ASC, e.hora ASC
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Error al obtener candidatos activos:', err);
      return res.status(500).render('error', { 
        message: 'Error al obtener los candidatos',
        user: req.session.user 
      });
    }
    
    console.log(`📋 Candidatos activos encontrados: ${results.length}`);
    
    res.render('admin/candidatos', { 
      candidatos: results,
      user: req.session.user 
    });
  });
});

// API para candidatos activos (UNIFICADA)
app.get('/api/candidatos-activos', requireAuth, (req, res) => {
  const query = `
    SELECT 
      u.id,
      u.nombre,
      u.correo,
      u.telefono,
      u.direccion,
      u.tipo_contrato,
      u.fecha_registro,
      u.archivo_cv,
      COUNT(e.id) as total_entrevistas,
      MAX(e.fecha) as ultima_entrevista,
      CASE 
        WHEN COUNT(CASE WHEN e.estatus = 'pendiente' THEN 1 END) > 0 THEN 'Con entrevista pendiente'
        WHEN COUNT(CASE WHEN e.resultado = 'aprobado' THEN 1 END) > 0 THEN 'Aprobado'
        ELSE 'En evaluación'
      END as estado_proceso
    FROM usuarios u 
    LEFT JOIN entrevistas e ON u.id = e.usuario_id 
    GROUP BY u.id, u.nombre, u.correo, u.telefono, u.direccion, u.tipo_contrato, u.fecha_registro, u.archivo_cv
    ORDER BY u.fecha_registro DESC
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Error al obtener candidatos activos:', err);
      return res.status(500).json({ 
        success: false,
        message: 'Error al obtener candidatos',
        error: process.env.NODE_ENV === 'development' ? err.message : null
      });
    }
    
    console.log(`📋 Candidatos activos encontrados: ${results.length}`);
    
    res.json(results);
  });
});

// ✅ Nueva API: Obtener candidatos activos desde vista (UNIFICADA)
app.get("/api/candidatos_activos", requireAuth, async (req, res) => {
  try {
    // Intentar usar vista primero, si no existe usar query alternativo
    let query = "SELECT * FROM vista_candidatos_activos";
    
    try {
      const [rows] = await db.promise().query(query);
      res.json(rows);
    } catch (viewError) {
      // Si la vista no existe, usar query alternativo
      console.log('Vista no encontrada, usando query alternativo');
      const alternativeQuery = `
        SELECT DISTINCT
          u.id,
          u.nombre,
          u.correo,
          u.telefono,
          u.direccion,
          u.tipo_contrato as puesto,
          u.fecha_registro as fecha_contratacion,
          ca.estado as estado_candidato,
          'activo' as estado
        FROM usuarios u 
        LEFT JOIN candidatos_activos ca ON u.id = ca.usuario_id
        WHERE (
          ca.estado = 'activo' OR 
          EXISTS(
            SELECT 1 FROM entrevistas e2 
            WHERE e2.usuario_id = u.id 
            AND e2.estatus = 'completada' 
            AND e2.resultado = 'aprobado'
          )
        )
        ORDER BY u.fecha_registro DESC
      `;
      const [alternativeRows] = await db.promise().query(alternativeQuery);
      res.json(alternativeRows);
    }
  } catch (err) {
    console.error('❌ Error al obtener candidatos activos:', err);
    res.status(500).json({ 
      success: false,
      message: "Error al obtener candidatos activos: " + err.message 
    });
  }
});

// ========================================
// RUTAS DE VISUALIZACIÓN - ENTREVISTAS
// ========================================

// Entrevistas pendientes (vista)
app.get('/entrevistas-pendientes', requireAuth, (req, res) => {
  const query = `
    SELECT 
      e.id,
      u.nombre as candidato,
      u.correo,
      u.telefono,
      u.tipo_contrato as puesto,
      e.fecha,
      e.hora,
      e.estatus,
      u.direccion
    FROM entrevistas e 
    INNER JOIN usuarios u ON e.usuario_id = u.id 
    WHERE e.estatus = 'pendiente'
    ORDER BY e.fecha ASC, e.hora ASC
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Error al obtener entrevistas pendientes:', err);
      return res.status(500).render('error', { 
        message: 'Error al obtener las entrevistas pendientes',
        user: req.session.user 
      });
    }
    
    console.log(`📅 Entrevistas pendientes: ${results.length}`);
    
    res.render('admin/entrevistas_pendientes', { 
      entrevistas: results,
      user: req.session.user 
    });
  });
});

// API para entrevistas pendientes (UNIFICADA)
app.get('/api/entrevistas-pendientes', requireAuth, (req, res) => {
  // ✅ Usar datos directos de la tabla entrevistas
  const query = `
    SELECT 
      e.id,
      e.nombre as candidato,
      e.correo,
      e.telefono,
      e.tipo_contrato as puesto,
      e.fecha,
      e.hora,
      e.estatus,
      e.direccion,
      e.archivo_cv,
      CONCAT(e.fecha, ' ', e.hora) as fecha_completa,
      CASE 
        WHEN CONCAT(e.fecha, ' ', e.hora) < NOW() THEN 'Vencida'
        WHEN DATE(e.fecha) = CURDATE() THEN 'Hoy'
        WHEN e.fecha = DATE_ADD(CURDATE(), INTERVAL 1 DAY) THEN 'Mañana'
        ELSE 'Próxima'
      END as urgencia
    FROM entrevistas e 
    WHERE e.estatus = 'pendiente'
    ORDER BY e.fecha ASC, e.hora ASC
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Error en API entrevistas pendientes:', err);
      return res.status(500).json({ error: 'Error al obtener entrevistas' });
    }
    
    console.log(`📅 Entrevistas pendientes encontradas: ${results.length}`);
    res.json(results);
  });
});

// ✅ Nueva API: Obtener todas las entrevistas (UNIFICADA)
app.get("/api/entrevistas", requireAuth, async (req, res) => {
  try {
    let query;
    
    // Intentar usar vista primero
    try {
      const [viewRows] = await db.promise().query("SELECT * FROM vista_entrevistas_pendientes");
      res.json(viewRows);
      return;
    } catch (viewError) {
      // Si la vista no existe, usar query alternativo
      console.log('Vista no encontrada, usando query alternativo');
    }
    
    // Query alternativo si la vista no existe
    query = `
      SELECT 
        e.id,
        e.nombre as candidato,
        e.correo,
        e.telefono,
        e.tipo_contrato as puesto,
        e.fecha,
        e.hora,
        e.estatus,
        e.resultado,
        e.direccion,
        e.archivo_cv,
        CASE 
          WHEN e.archivo_cv IS NOT NULL 
          THEN CONCAT('/uploads/', e.archivo_cv)
          ELSE NULL 
        END as cv_path
      FROM entrevistas e 
      ORDER BY 
        CASE e.estatus
          WHEN 'pendiente' THEN 1
          WHEN 'reprogramada' THEN 2  
          WHEN 'completada' THEN 3
          WHEN 'cancelada' THEN 4
          ELSE 5
        END,
        e.fecha ASC, e.hora ASC
    `;
    
    const [rows] = await db.promise().query(query);
    res.json(rows);
    
  } catch (err) {
    console.error('❌ Error al obtener entrevistas:', err);
    res.status(500).json({ 
      success: false,
      message: "Error al obtener entrevistas: " + err.message 
    });
  }
});

// ========================================
// RUTAS DE ADMINISTRACIÓN - ENTREVISTAS
// ========================================

// Admin entrevistas (vista)
app.get('/admin/entrevistas', requireAuth, (req, res) => {
  const sql = `
    SELECT 
      e.id,
      u.nombre as candidato,
      u.correo,
      u.telefono,
      u.tipo_contrato as puesto,
      e.fecha,
      e.hora,
      e.estatus,
      u.direccion
    FROM entrevistas e 
    INNER JOIN usuarios u ON e.usuario_id = u.id 
    WHERE e.estatus = 'pendiente'
    ORDER BY e.fecha ASC, e.hora ASC
  `;

  db.query(sql, (err, entrevistas) => {
    if (err) {
      console.error('❌ Error al obtener entrevistas admin:', err);
      return res.status(500).render('error', { 
        message: 'Error al cargar datos',
        user: req.session.user 
      });
    }

    res.render('admin/entrevistas_pendientes', {
      user: req.session.user,
      entrevistas: entrevistas
    });
  });
});

// Mostrar formulario para nueva entrevista
app.get('/entrevistas/nueva', requireAuth, async (req, res) => {
  let connection;
  try {
    connection = await db.promise();
    const [candidatos] = await connection.query('SELECT id, nombre FROM usuarios');
    res.render('admin/formulario_nueva_entrevista', { 
      candidatos,
      user: req.session.user 
    });
  } catch (error) {
    console.error('Error al cargar candidatos:', error);
    res.status(500).render('error', {
      message: 'Error al cargar el formulario',
      user: req.session.user
    });
  }
});

// Registrar nueva entrevista
app.post('/entrevistas/nueva', upload.single('archivo_cv'), (req, res) => {
  const { nombre, correo, telefono, direccion, tipo_contrato, fecha, hora, notas } = req.body;
  const archivo_cv = req.file ? req.file.filename : null;

  // Calcular rango de 15 min
  const [h, m] = hora.split(':');
  const inicio = `${h}:${m}`;
  const fin = new Date(`1970-01-01T${hora}:00`);
  fin.setMinutes(fin.getMinutes() + 15);
  const finHora = fin.toTimeString().slice(0, 5);

  const sqlCheck = `
    SELECT * FROM entrevistas 
    WHERE fecha = ? 
      AND (
        (hora >= ? AND hora < ?) -- hay entrevista en este bloque
        OR
        (hora < ? AND ADDTIME(hora, '00:15:00') > ?) -- se solapa con otra
      )
  `;

  db.query(sqlCheck, [fecha, inicio, finHora, inicio, inicio], (err, results) => {
    if (err) {
      console.error("❌ Error al verificar horario:", err);
      return res.status(500).send("Error en verificación de horario.");
    }

    if (results.length > 0) {
      return res.status(400).send("⏰ Ese horario ya está ocupado.");
    }

    // Si está libre, guardar entrevista
    const sqlInsert = `
      INSERT INTO entrevistas 
      (nombre, correo, telefono, direccion, tipo_contrato, archivo_cv, fecha, hora, notas)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(sqlInsert, [nombre, correo, telefono, direccion, tipo_contrato, archivo_cv, fecha, hora, notas], (err, result) => {
      if (err) {
        console.error("❌ Error al guardar entrevista:", err);
        return res.status(500).send("Error al registrar entrevista.");
      }
      res.redirect('/dashboard');
    });
  });
});

// Editar entrevista - Mostrar formulario
app.get('/entrevistas/:id/editar', requireAuth, (req, res) => {
  const query = `
    SELECT 
      e.id,
      e.usuario_id,
      u.nombre as candidato,
      u.correo,
      u.telefono,
      u.tipo_contrato as puesto,
      e.fecha,
      e.hora,
      e.estatus,
      u.direccion
    FROM entrevistas e 
    INNER JOIN usuarios u ON e.usuario_id = u.id 
    WHERE e.id = ?
  `;
  
  db.query(query, [req.params.id], (err, results) => {
    if (err) {
      console.error('❌ Error al obtener entrevista:', err);
      return res.status(500).render('error', { 
        message: 'Error al obtener la entrevista',
        user: req.session.user 
      });
    }
    
    if (results.length === 0) {
      return res.status(404).render('error', {
        message: 'Entrevista no encontrada',
        user: req.session.user
      });
    }

    res.render('admin/editar_entrevista', { 
      entrevista: results[0],
      user: req.session.user 
    });
  });
});

// Editar entrevista - Procesar formulario
app.post('/entrevistas/:id/editar', requireAuth, (req, res) => {
  const { fecha, hora } = req.body;
  
  if (!fecha || !hora) {
    return res.status(400).render('error', {
      message: 'Fecha y hora son requeridos',
      user: req.session.user
    });
  }
  
  const query = 'UPDATE entrevistas SET fecha=?, hora=?, estatus=? WHERE id=?';
  
  db.query(query, [fecha, hora, 'pendiente', req.params.id], (err, results) => {
    if (err) {
      console.error('❌ Error al actualizar entrevista:', err);
      return res.status(500).render('error', { 
        message: 'Error al actualizar la entrevista',
        user: req.session.user 
      });
    }
    
    console.log(`✅ Entrevista ${req.params.id} actualizada`);
    res.redirect('/dashboard');
  });
});

// Reprogramar entrevista - Mostrar formulario
app.get('/entrevistas/:id/reprogramar', requireAuth, (req, res) => {
  const query = `
    SELECT 
      e.id,
      e.usuario_id,
      u.nombre as candidato,
      u.correo,
      u.telefono,
      u.tipo_contrato as puesto,
      e.fecha,
      e.hora,
      e.estatus,
      u.direccion
    FROM entrevistas e 
    INNER JOIN usuarios u ON e.usuario_id = u.id 
    WHERE e.id = ?
  `;
  
  db.query(query, [req.params.id], (err, results) => {
    if (err) {
      console.error('❌ Error al obtener entrevista:', err);
      return res.status(500).render('error', { 
        message: 'Error al obtener la entrevista',
        user: req.session.user 
      });
    }
    
    if (results.length === 0) {
      return res.status(404).render('error', {
        message: 'Entrevista no encontrada',
        user: req.session.user
      });
    }

    res.render('admin/reprogramar_entrevista', { 
      entrevista: results[0],
      user: req.session.user 
    });
  });
});

// Reprogramar entrevista - Procesar formulario
app.post('/entrevistas/:id/reprogramar', requireAuth, (req, res) => {
  const { fecha, hora } = req.body;
  
  if (!fecha || !hora) {
    return res.status(400).render('error', {
      message: 'Fecha y hora son requeridos',
      user: req.session.user
    });
  }
  
  const query = 'UPDATE entrevistas SET fecha=?, hora=?, estatus=? WHERE id=?';
  
  db.query(query, [fecha, hora, 'pendiente', req.params.id], (err, results) => {
    if (err) {
      console.error('❌ Error al reprogramar entrevista:', err);
      return res.status(500).render('error', { 
        message: 'Error al reprogramar la entrevista',
        user: req.session.user 
      });
    }
    
    console.log(`✅ Entrevista ${req.params.id} reprogramada`);
    res.redirect('/dashboard');
  });
});

// ✅ Eliminar entrevista (UNIFICADA)
app.delete('/entrevistas/:id', requireAuth, async (req, res) => {
  const entrevistaId = req.params.id;
  
  try {
    // Verificar que la entrevista existe
    const [checkResult] = await db.promise().query(
      'SELECT id, usuario_id FROM entrevistas WHERE id = ?', 
      [entrevistaId]
    );
    
    if (checkResult.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: 'Entrevista no encontrada' 
      });
    }
    
    const usuarioId = checkResult[0].usuario_id;
    
    let connection;
    try {
      connection = await db.promise();
      await connection.beginTransaction();
      
      // Eliminar la entrevista
      await connection.query('DELETE FROM entrevistas WHERE id = ?', [entrevistaId]);
      
      // Si hay usuario_id, verificar si tiene más entrevistas
      if (usuarioId) {
        const [otrasEntrevistas] = await connection.query(
          'SELECT COUNT(*) as count FROM entrevistas WHERE usuario_id = ?', 
          [usuarioId]
        );
        
        // Si no tiene más entrevistas, eliminar también el usuario
        if (otrasEntrevistas[0].count === 0) {
          await connection.query('DELETE FROM usuarios WHERE id = ?', [usuarioId]);
          console.log(`✅ Usuario ${usuarioId} también eliminado`);
        }
      }
      
      await connection.commit();
      console.log(`✅ Entrevista ${entrevistaId} eliminada`);
      
      if (req.headers.accept && req.headers.accept.includes('application/json')) {
        res.json({ success: true, message: 'Entrevista eliminada correctamente' });
      } else {
        res.redirect('/admin/entrevistas_pendientes');
      }
      
    } catch (error) {
      if (connection) await connection.rollback();
      throw error;
    }
    
  } catch (error) {
    console.error('❌ Error al eliminar entrevista:', error);
    
    if (req.headers.accept && req.headers.accept.includes('application/json')) {
      res.status(500).json({ 
        success: false, 
        message: 'Error al eliminar entrevista: ' + error.message 
      });
    } else {
      res.status(500).render('error', { 
        message: 'Error al eliminar la entrevista',
        user: req.session.user 
      });
    }
  }
});

// ✅ API: Eliminar entrevista (alternativa)
app.delete("/api/entrevistas/:id", requireAuth, async (req, res) => {
  try {
    const [result] = await db.promise().query("DELETE FROM entrevistas WHERE id = ?", [
      req.params.id,
    ]);
    if (result.affectedRows === 0)
      return res.status(404).json({ success: false, message: "Entrevista no encontrada" });
    
    console.log(`✅ Entrevista ${req.params.id} eliminada via API`);
    res.json({ success: true, message: "Entrevista eliminada correctamente" });
  } catch (err) {
    console.error('❌ Error al eliminar entrevista via API:', err);
    res.status(500).json({ success: false, message: "Error al eliminar entrevista: " + err.message });
  }
});

// ✅ Cambiar estatus de entrevista (UNIFICADA Y MEJORADA)
app.put('/api/entrevistas/:id/estatus', requireAuth, async (req, res) => {
  const { estatus, resultado } = req.body;
  const entrevistaId = req.params.id;

  if (!estatus) {
    return res.status(400).json({ 
      success: false, 
      message: 'El estatus es requerido' 
    });
  }

  let connection;
  try {
    connection = await db.promise();
    await connection.beginTransaction();

    // Obtener datos de la entrevista
    const [entrevistaData] = await connection.query(
      'SELECT * FROM entrevistas WHERE id = ?', 
      [entrevistaId]
    );

    if (entrevistaData.length === 0) {
      await connection.rollback();
      return res.status(404).json({ 
        success: false, 
        message: 'Entrevista no encontrada' 
      });
    }

    const entrevista = entrevistaData[0];

    // Actualizar estatus
    const updateFields = ['estatus = ?'];
    const updateValues = [estatus];

    if (resultado) {
      updateFields.push('resultado = ?');
      updateValues.push(resultado);
    }

    updateFields.push('fecha_actualizacion = NOW()');
    updateValues.push(entrevistaId);

    const updateQuery = `UPDATE entrevistas SET ${updateFields.join(', ')} WHERE id = ?`;
    await connection.query(updateQuery, updateValues);

    // Si se aprueba, crear usuario y candidato activo
    if (estatus === 'completada' && resultado === 'aprobado') {
      let usuarioId = entrevista.usuario_id;

      // Crear usuario si no existe
      if (!usuarioId) {
        const [usuarioResult] = await connection.query(`
          INSERT INTO usuarios (nombre, correo, telefono, direccion, tipo_contrato, archivo_cv)
          VALUES (?, ?, ?, ?, ?, ?)
        `, [
          entrevista.nombre,
          entrevista.correo,
          entrevista.telefono,
          entrevista.direccion,
          entrevista.tipo_contrato,
          entrevista.archivo_cv
        ]);

        usuarioId = usuarioResult.insertId;

        // Actualizar entrevista con usuario_id
        await connection.query(
          'UPDATE entrevistas SET usuario_id = ? WHERE id = ?',
          [usuarioId, entrevistaId]
        );
      }

      // Agregar a candidatos activos
      await connection.query(`
        INSERT IGNORE INTO candidatos_activos 
        (usuario_id, nombre, correo, telefono, direccion, puesto, fecha_contratacion, estado)
        VALUES (?, ?, ?, ?, ?, ?, NOW(), 'activo')
      `, [
        usuarioId,
        entrevista.nombre,
        entrevista.correo,
        entrevista.telefono,
        entrevista.direccion,
        entrevista.tipo_contrato
      ]);
    }

    await connection.commit();
    
    console.log(`✅ Estatus de entrevista ${entrevistaId} actualizado: ${estatus}${resultado ? ` (${resultado})` : ''}`);

    res.json({ 
      success: true, 
      message: 'Estatus actualizado correctamente',
      estatus: estatus,
      resultado: resultado || null
    });

  } catch (error) {
    if (connection) await connection.rollback();
    console.error('❌ Error al actualizar estatus:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error al actualizar estatus: ' + error.message 
    });
  }
});

// ✅ Cambiar estado de entrevista (ALTERNATIVA SIMPLIFICADA)
app.put("/api/entrevistas/:id/estado", requireAuth, async (req, res) => {
  try {
    const { resultado } = req.body;
    const [result] = await db.promise().query(
      "UPDATE entrevistas SET resultado = ? WHERE id = ?",
      [resultado, req.params.id]
    );
    if (result.affectedRows === 0)
      return res.status(404).json({ success: false, message: "Entrevista no encontrada" });
    
    console.log(`✅ Estado de entrevista ${req.params.id} actualizado a: ${resultado}`);
    res.json({ success: true, message: "Estado actualizado correctamente" });
  } catch (err) {
    console.error('❌ Error al actualizar estado:', err);
    res.status(500).json({ success: false, message: "Error al actualizar estado: " + err.message });
  }
});

// ✅ Aprobar entrevista (UNIFICADA Y MEJORADA)
app.put('/api/entrevistas/:id/aprobar', requireAuth, async (req, res) => {
  const entrevistaId = req.params.id;

  let connection;
  try {
    connection = await db.promise();
    await connection.beginTransaction();

    // 1. Obtener datos de la entrevista
    const [entrevistaData] = await connection.query(
      'SELECT * FROM entrevistas WHERE id = ?', 
      [entrevistaId]
    );

    if (entrevistaData.length === 0) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: 'Entrevista no encontrada'
      });
    }

    const entrevista = entrevistaData[0];
    let usuarioId = entrevista.usuario_id;

    // 2. Si no existe usuario, crearlo
    if (!usuarioId) {
      const [usuarioResult] = await connection.query(`
        INSERT INTO usuarios (nombre, correo, telefono, direccion, tipo_contrato, archivo_cv)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [
        entrevista.nombre,
        entrevista.correo,
        entrevista.telefono,
        entrevista.direccion,
        entrevista.tipo_contrato,
        entrevista.archivo_cv
      ]);

      usuarioId = usuarioResult.insertId;

      // Actualizar entrevista con el usuario_id
      await connection.query(
        'UPDATE entrevistas SET usuario_id = ? WHERE id = ?',
        [usuarioId, entrevistaId]
      );
    }

    // 3. Aprobar entrevista
    await connection.query(
      'UPDATE entrevistas SET estatus = ?, resultado = ?, fecha_actualizacion = NOW() WHERE id = ?',
      ['completada', 'aprobado', entrevistaId]
    );

    // 4. Agregar a candidatos activos
    await connection.query(`
      INSERT IGNORE INTO candidatos_activos 
      (usuario_id, nombre, correo, telefono, direccion, puesto, fecha_contratacion, estado)
      VALUES (?, ?, ?, ?, ?, ?, NOW(), 'activo')
    `, [
      usuarioId,
      entrevista.nombre,
      entrevista.correo,
      entrevista.telefono,
      entrevista.direccion,
      entrevista.tipo_contrato
    ]);

    await connection.commit();
    
    console.log(`✅ Entrevista ${entrevistaId} aprobada. Usuario ${usuarioId} creado y agregado a candidatos activos`);
    
    res.json({ 
      success: true, 
      message: 'Entrevista aprobada y candidato agregado exitosamente',
      usuario_id: usuarioId
    });

  } catch (error) {
    if (connection) await connection.rollback();
    console.error('❌ Error al aprobar entrevista:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error al aprobar entrevista: ' + error.message 
    });
  }
});

// ========================================
// RUTAS DE ADMINISTRACIÓN - CANDIDATOS
// ========================================

// Mostrar formulario para nuevo candidato
app.get('/candidatos/nuevo', requireAuth, (req, res) => {
  res.render('admin/formulario_nuevo_candidato', {
    user: req.session.user
  });
});

// Registrar nuevo candidato (ÚNICA VERSIÓN)
app.post('/candidatos/registrar', requireAuth, upload.single('archivo_cv'), async (req, res) => {
  const { nombre, correo, telefono, direccion, tipo_contrato } = req.body;
  const archivo_cv = req.file?.filename || null;

  if (!nombre || !correo || !telefono || !tipo_contrato) {
    return res.status(400).render('error', {
      message: 'Nombre, correo, teléfono y tipo de contrato son requeridos',
      user: req.session.user
    });
  }

  let connection;
  try {
    connection = await db.promise();
    await connection.beginTransaction();

    // Insertar en usuarios
    const [result] = await connection.query(
      'INSERT INTO usuarios (nombre, correo, telefono, direccion, tipo_contrato, archivo_cv) VALUES (?, ?, ?, ?, ?, ?)',
      [nombre, correo, telefono, direccion, tipo_contrato, archivo_cv]
    );

    await connection.commit();
    console.log(`✅ Candidato registrado: ${nombre}`);
    res.redirect('/dashboard');
    
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Error al registrar candidato:', error);
    res.status(500).render('error', {
      message: 'Error al registrar candidato: ' + error.message,
      user: req.session.user
    });
  }
});

// ✅ Editar datos de un candidato activo (UNIFICADA)
app.put("/api/candidatos_activos/:id", requireAuth, async (req, res) => {
  try {
    const { nombre, correo, telefono, direccion, tipo_contrato } = req.body;
    const [result] = await db.promise().query(
      "UPDATE usuarios SET nombre = ?, correo = ?, telefono = ?, direccion = ?, tipo_contrato = ? WHERE id = ?",
      [nombre, correo, telefono, direccion, tipo_contrato, req.params.id]
    );
    if (result.affectedRows === 0)
      return res.status(404).json({ success: false, message: "Candidato no encontrado" });
    
    console.log(`✅ Candidato ${req.params.id} actualizado`);
    res.json({ success: true, message: "Candidato actualizado correctamente" });
  } catch (err) {
    console.error('❌ Error al actualizar candidato:', err);
    res.status(500).json({ success: false, message: "Error al actualizar candidato: " + err.message });
  }
});

// Editar candidato - Mostrar formulario
app.get('/candidatos/:id/editar', requireAuth, (req, res) => {
  const query = `
    SELECT 
      u.id,
      u.nombre,
      u.correo,
      u.telefono,
      u.direccion,
      u.tipo_contrato,
      u.fecha_registro
    FROM usuarios u 
    WHERE u.id = ?
  `;
  
  db.query(query, [req.params.id], (err, results) => {
    if (err) {
      console.error('❌ Error al obtener candidato:', err);
      return res.status(500).render('error', { 
        message: 'Error al obtener el candidato',
        user: req.session.user 
      });
    }
    
    if (results.length === 0) {
      return res.status(404).render('error', {
        message: 'Candidato no encontrado',
        user: req.session.user
      });
    }

    res.render('admin/editar_candidato', { 
      candidato: results[0],
      user: req.session.user 
    });
  });
});

// Editar candidato - Procesar formulario
app.post('/candidatos/:id/editar', requireAuth, (req, res) => {
  const { nombre, correo, telefono, direccion, tipo_contrato } = req.body;
  
  if (!nombre || !correo || !telefono) {
    return res.status(400).render('error', {
      message: 'Nombre, correo y teléfono son requeridos',
      user: req.session.user
    });
  }
  
  const query = `
    UPDATE usuarios 
    SET nombre=?, correo=?, telefono=?, direccion=?, tipo_contrato=? 
    WHERE id=?
  `;
  
  db.query(query, [nombre, correo, telefono, direccion, tipo_contrato, req.params.id], (err, results) => {
    if (err) {
      console.error('❌ Error al actualizar candidato:', err);
      return res.status(500).render('error', { 
        message: 'Error al actualizar el candidato',
        user: req.session.user 
      });
    }
    
    console.log(`✅ Candidato ${req.params.id} actualizado`);
    res.redirect('/dashboard');
  });
});

// ✅ Eliminar candidato activo (UNIFICADA)
app.delete("/api/candidatos_activos/:id", requireAuth, async (req, res) => {
  let connection;
  
  try {
    connection = await db.promise();
    await connection.beginTransaction();
    
    // Eliminar de candidatos_activos primero
    await connection.query('DELETE FROM candidatos_activos WHERE usuario_id = ?', [req.params.id]);
    
    // Eliminar entrevistas relacionadas
    await connection.query('DELETE FROM entrevistas WHERE usuario_id = ?', [req.params.id]);
    
    // Eliminar usuario
    const [result] = await connection.query('DELETE FROM usuarios WHERE id = ?', [req.params.id]);
    
    if (result.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: "Candidato no encontrado" });
    }
    
    await connection.commit();
    console.log(`✅ Candidato ${req.params.id} eliminado completamente`);
    res.json({ success: true, message: "Candidato eliminado correctamente" });
    
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('❌ Error al eliminar candidato:', err);
    res.status(500).json({ success: false, message: "Error al eliminar candidato: " + err.message });
  }
});

// Eliminar candidato (vista)
app.delete('/candidatos/:id', requireAuth, async (req, res) => {
  let connection;
  
  try {
    connection = await db.promise();
    await connection.beginTransaction();
    
    // Eliminar entrevistas relacionadas
    await connection.query('DELETE FROM entrevistas WHERE usuario_id = ?', [req.params.id]);
    
    // Eliminar usuario
    await connection.query('DELETE FROM usuarios WHERE id = ?', [req.params.id]);
    
    await connection.commit();
    console.log(`✅ Candidato ${req.params.id} eliminado`);
    res.redirect('/dashboard');
    
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('❌ Error al eliminar candidato:', error);
    return res.status(500).render('error', { 
      message: 'Error al eliminar el candidato',
      user: req.session.user 
    });
  }
});

// ========================================
// RUTAS DE REPORTES
// ========================================

// Ruta base para reportes
app.get('/reportes', requireAuth, (req, res) => {
  res.render('admin/reportes', {
    user: req.session.user,
    titulo: 'Reportes del Sistema'
  });
});

// Exportar Excel
app.get('/reportes/excel', requireAuth, async (req, res) => {
  let connection;
  try {
    connection = await db.promise();
    const [datos] = await connection.query(`
      SELECT 
        u.nombre, 
        u.correo, 
        u.telefono, 
        u.direccion, 
        u.tipo_contrato,
        u.fecha_registro,
        e.fecha as fecha_entrevista, 
        e.hora as hora_entrevista, 
        e.estatus
      FROM usuarios u 
      INNER JOIN entrevistas e ON u.id = e.usuario_id
      ORDER BY e.fecha DESC
    `);
    
    // Crear libro de Excel
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(datos, {
      header: [
        'nombre', 'correo', 'telefono', 'direccion', 'tipo_contrato',
        'fecha_registro', 'fecha_entrevista', 'hora_entrevista', 'estatus'
      ]
    });
    
    // Configurar encabezados en español
    XLSX.utils.sheet_add_aoa(ws, [[
      'Nombre', 'Correo', 'Teléfono', 'Dirección', 'Tipo Contrato',
      'Fecha Registro', 'Fecha Entrevista', 'Hora Entrevista', 'Estatus'
    ]], { origin: 'A1' });
    
    XLSX.utils.book_append_sheet(wb, ws, 'Candidatos');
    
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    
    const fecha = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Disposition', `attachment; filename=candidatos_${fecha}.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
    
    console.log(`✅ Reporte Excel generado: ${datos.length} registros`);
    
  } catch (err) {
    console.error('Error al exportar Excel:', err);
    res.status(500).render('error', {
      message: 'Error al generar el archivo Excel',
      user: req.session.user
    });
  }
});

// ========================================
// APIs PARA DASHBOARD
// ========================================

// Ruta para obtener entrevistas de hoy
app.get('/api/entrevistas-hoy', requireAuth, (req, res) => {
  const hoy = new Date().toISOString().split('T')[0]; // Formato YYYY-MM-DD
  
  const query = `
    SELECT 
      e.id,
      u.nombre as candidato,
      e.fecha,
      e.hora,
      u.tipo_contrato as puesto,
      e.estatus
    FROM entrevistas e
    INNER JOIN usuarios u ON e.usuario_id = u.id
    WHERE DATE(e.fecha) = ?
    ORDER BY e.hora ASC
  `;
  
  db.query(query, [hoy], (err, rows) => {
    if (err) {
      console.error('Error al obtener entrevistas de hoy:', err);
      return res.status(500).json({ error: 'Error interno del servidor' });
    }
    
    console.log(`📅 Entrevistas de hoy (${hoy}):`, rows.length);
    res.json(rows);
  });
});

// Ruta para obtener estadísticas generales (CORREGIDA)
app.get('/api/estadisticas-generales', requireAuth, async (req, res) => {
  let connection;
  try {
    connection = await db.promise();
    
    // Ejecutar todas las consultas en paralelo para mejor rendimiento
    const [
      [totalUsuarios],
      [entrevistasCompletadas], 
      [candidatosAprobados],
      [tiempoCompleto],
      [medioTiempo],
      [entrevistasPendientes],
      [entrevistasHoy]
    ] = await Promise.all([
      connection.query('SELECT COUNT(*) as count FROM usuarios'),
      connection.query("SELECT COUNT(*) as count FROM entrevistas WHERE estatus = 'completada'"),
      connection.query("SELECT COUNT(*) as count FROM entrevistas WHERE resultado = 'aprobado'"),
      connection.query("SELECT COUNT(*) as count FROM usuarios WHERE tipo_contrato = 'tiempo_completo'"),
      connection.query("SELECT COUNT(*) as count FROM usuarios WHERE tipo_contrato = 'medio_tiempo'"),
      connection.query("SELECT COUNT(*) as count FROM entrevistas WHERE estatus = 'pendiente'"),
      connection.query("SELECT COUNT(*) as count FROM entrevistas WHERE DATE(fecha) = CURDATE()")
    ]);

    const estadisticas = {
      total_usuarios: totalUsuarios[0]?.count || 0,
      entrevistas_completadas: entrevistasCompletadas[0]?.count || 0,
      candidatos_aprobados: candidatosAprobados[0]?.count || 0,
      tiempo_completo: tiempoCompleto[0]?.count || 0,
      medio_tiempo: medioTiempo[0]?.count || 0,
      entrevistas_pendientes: entrevistasPendientes[0]?.count || 0,
      entrevistas_hoy: entrevistasHoy[0]?.count || 0,
      
    };

    console.log('📊 Estadísticas generales:', estadisticas);
    res.json(estadisticas);

  } catch (error) {
    console.error('Error al obtener estadísticas:', error);
    res.status(500).json({ 
      success: false,
      message: 'Error al obtener estadísticas',
      error: process.env.NODE_ENV === 'development' ? error.message : null
    });
  }
});

// ========================================
// RUTAS ADICIONALES
// ========================================

// Ruta para configuración
app.get('/configuracion', requireAuth, (req, res) => {
  res.render('admin/configuracion', {
    user: req.session.user,
    titulo: 'Configuración del Sistema'
  });
});

// Vista de candidatos (simplificada)
app.get('/candidatos', requireAuth, async (req, res) => {
  try {
    // Usar la vista que ya tienes definida en la BD o query alternativo
    let query;
    let candidatos;
    
    try {
      // Intentar usar vista primero
      query = 'SELECT * FROM vista_candidatos_activos ORDER BY fecha_contratacion DESC';
      [candidatos] = await db.promise().query(query);
    } catch (viewError) {
      // Si la vista no existe, usar query alternativo
      query = `
        SELECT DISTINCT
          u.id,
          u.nombre,
          u.correo,
          u.telefono,
          u.direccion,
          u.tipo_contrato as puesto,
          u.fecha_registro as fecha_contratacion,
          ca.estado as estado_candidato,
          'activo' as estado
        FROM usuarios u 
        LEFT JOIN candidatos_activos ca ON u.id = ca.usuario_id
        WHERE (
          ca.estado = 'activo' OR 
          EXISTS(
            SELECT 1 FROM entrevistas e2 
            WHERE e2.usuario_id = u.id 
            AND e2.estatus = 'completada' 
            AND e2.resultado = 'aprobado'
          )
        )
        ORDER BY u.fecha_registro DESC
      `;
      [candidatos] = await db.promise().query(query);
    }
    
    res.render('admin/candidatos', { 
      candidatos: candidatos,
      user: req.session.user,
      titulo: 'Candidatos Activos'
    });
    
  } catch (err) {
    console.error('❌ Error al cargar candidatos:', err);
    res.status(500).render('error', {
      message: 'Error al cargar candidatos',
      user: req.session.user
    });
  }
});

// ✅ API: Obtener usuarios (UNIFICADA)
app.get("/usuarios", requireAuth, (req, res) => {
  db.query("SELECT * FROM usuarios", (err, results) => {
    if (err) {
      console.error('❌ Error al obtener usuarios:', err);
      return res.status(500).json({ 
        success: false,
        message: "Error en DB: " + err.message 
      });
    }
    
    console.log(`👥 Usuarios encontrados: ${results.length}`);
    res.json(results);
  });
});

// ========================================
// RUTAS DE ENTREVISTAS (EXTERNAS)
// ========================================

// Usar rutas externas de entrevistas
app.use('/entrevistas', entrevistaRoutes);
app.use('/', entrevistaRoutes);

// ========================================
// RUTAS ADICIONALES PARA FUNCIONALIDADES ESPECÍFICAS
// ========================================

// EJEMPLO: ruta que recibe el "nuevo formulario" interno
app.post('/programar-entrevista', async (req, res) => {
  try {
    const { nombre, correo, telefono, fecha_entrevista } = req.body;

    // fecha_entrevista viene como "YYYY-MM-DDTHH:mm" (o "YYYY-MM-DD HH:mm")
    const [fecha, hm] = String(fecha_entrevista || '')
      .trim()
      .split(/[T ]/); // separa por 'T' o por espacio
    if (!fecha || !hm) {
      return res.status(400).send('Fecha/hora inválidas');
    }
    const hora = hm.length === 5 ? hm + ':00' : hm; // asegura HH:mm:ss

    let connection;
    try {
      connection = await db.promise();
      await connection.beginTransaction();

      // 1. Insertar usuario primero
      const [usuarioResult] = await connection.query(
        'INSERT INTO usuarios (nombre, correo, telefono, tipo_contrato) VALUES (?, ?, ?, ?)',
        [nombre, correo, telefono, 'tiempo_completo'] // Asignar tipo por defecto
      );

      const usuarioId = usuarioResult.insertId;

      // 2. Insertar entrevista con usuario_id
      await connection.query(
        'INSERT INTO entrevistas (usuario_id, fecha, hora, estatus) VALUES (?, ?, ?, ?)',
        [usuarioId, fecha, hora, 'pendiente']
      );

      await connection.commit();
      console.log(`✅ Entrevista programada para ${nombre}`);
      res.redirect('/dashboard?mensaje=Entrevista programada exitosamente');

    } catch (error) {
      if (connection) await connection.rollback();
      throw error;
    }

  } catch (err) {
    console.error('❌ Error al programar entrevista:', err);
    res.status(500).render('error', {
      message: 'Error al programar entrevista',
      user: req.session.user
    });
  }
});

// Registrar entrevista desde formulario interno
app.post('/registrar-entrevista', requireAuth, (req, res) => {
  const { nombre, correo, telefono, fecha, hora, tipo_contrato } = req.body;

  if (!nombre || !correo || !telefono || !fecha || !hora) {
    return res.status(400).json({
      success: false,
      message: 'Todos los campos son requeridos'
    });
  }

  // Usar transacción para crear usuario y entrevista
  db.beginTransaction((err) => {
    if (err) {
      console.error('Error al iniciar transacción:', err);
      return res.status(500).json({
        success: false,
        message: 'Error interno del servidor'
      });
    }

    // 1. Crear usuario
    const sqlUsuario = `
      INSERT INTO usuarios (nombre, correo, telefono, tipo_contrato)
      VALUES (?, ?, ?, ?)
    `;

    db.query(sqlUsuario, [nombre, correo, telefono, tipo_contrato || 'tiempo_completo'], (err, result) => {
      if (err) {
        return db.rollback(() => {
          console.error('Error al crear usuario:', err);
          res.status(500).json({
            success: false,
            message: 'Error al registrar usuario'
          });
        });
      }

      const usuarioId = result.insertId;

      // 2. Crear entrevista
      const sqlEntrevista = `
        INSERT INTO entrevistas (usuario_id, fecha, hora, estatus)
        VALUES (?, ?, ?, 'pendiente')
      `;

      db.query(sqlEntrevista, [usuarioId, fecha, hora], (err2) => {
        if (err2) {
          return db.rollback(() => {
            console.error('Error al crear entrevista:', err2);
            res.status(500).json({
              success: false,
              message: 'Error al programar entrevista'
            });
          });
        }

        // Confirmar transacción
        db.commit((err3) => {
          if (err3) {
            return db.rollback(() => {
              console.error('Error al confirmar transacción:', err3);
              res.status(500).json({
                success: false,
                message: 'Error al confirmar registro'
              });
            });
          }

          console.log(`✅ Entrevista registrada: ${nombre}`);
          res.json({
            success: true,
            message: 'Entrevista registrada exitosamente'
          });
        });
      });
    });
  });
});

// ========================================
// MANEJO DE ERRORES
// ========================================

app.use((err, req, res, next) => {
  console.error('❌ Error del servidor:', err);
  
  // Error de Multer
  if (err instanceof multer.MulterError) {
    return res.status(400).render('error', {
      message: 'Error en la subida de archivo: ' + err.message,
      user: req.session.user || null
    });
  }

  // Error de validación
  if (err.name === 'ValidationError') {
    return res.status(400).render('error', {
      message: 'Error de validación: ' + err.message,
      user: req.session.user || null
    });
  }

  // Error genérico
  const statusCode = err.statusCode || 500;
  const message = process.env.NODE_ENV === 'production' 
    ? 'Error interno del servidor' 
    : err.message;

  if (req.headers.accept && req.headers.accept.includes('application/json')) {
    res.status(statusCode).json({
      success: false,
      message: message,
      error: process.env.NODE_ENV === 'development' ? err.stack : null
    });
  } else {
    res.status(statusCode).render('error', {
      message: message,
      user: req.session.user || null
    });
  }
});

// ========================================
// RUTAS ADICIONALES MEJORADAS
// ========================================

// Ver detalles de una entrevista específica
app.get('/entrevistas/:id/ver', requireAuth, async (req, res) => {
  const entrevistaId = req.params.id;
  
  try {
    const query = `
      SELECT 
        e.id,
        e.fecha,
        e.hora,
        e.estatus,
        e.resultado,
        e.fecha_actualizacion,
        u.nombre,
        u.correo,
        u.telefono,
        u.direccion,
        u.tipo_contrato,
        u.fecha_registro,
        u.archivo_cv,
        CASE 
          WHEN u.archivo_cv IS NOT NULL 
          THEN CONCAT('/uploads/', u.archivo_cv)
          ELSE NULL 
        END as cv_path
      FROM entrevistas e 
      INNER JOIN usuarios u ON e.usuario_id = u.id 
      WHERE e.id = ?
    `;
    
    const [rows] = await db.promise().query(query, [entrevistaId]);
    
    if (rows.length === 0) {
      return res.status(404).render('error', {
        message: 'Entrevista no encontrada',
        user: req.session.user
      });
    }
    
    const entrevista = rows[0];
    
    res.render('admin/ver_entrevista', {
      entrevista: entrevista,
      user: req.session.user
    });
    
  } catch (error) {
    console.error('Error al obtener detalles de entrevista:', error);
    res.status(500).render('error', {
      message: 'Error al cargar los detalles de la entrevista',
      user: req.session.user
    });
  }
});

// API: Obtener una entrevista específica
app.get('/api/entrevistas/:id', requireAuth, (req, res) => {
  const query = `
    SELECT 
      e.id,
      u.nombre as candidato,
      u.correo,
      u.telefono,
      u.tipo_contrato as puesto,
      e.fecha,
      e.hora,
      e.estatus,
      e.resultado,
      u.direccion,
      u.archivo_cv,
      CASE 
        WHEN u.archivo_cv IS NOT NULL 
        THEN CONCAT('/uploads/', u.archivo_cv)
        ELSE NULL 
      END as cv_path
    FROM entrevistas e 
    INNER JOIN usuarios u ON e.usuario_id = u.id 
    WHERE e.id = ?
  `;
  
  db.query(query, [req.params.id], (err, results) => {
    if (err) {
      console.error('❌ Error al obtener entrevista específica:', err);
      return res.status(500).json({ 
        success: false,
        error: 'Error al obtener entrevista' 
      });
    }
    
    if (results.length === 0) {
      return res.status(404).json({ 
        success: false,
        message: 'Entrevista no encontrada' 
      });
    }
    
    res.json(results[0]);
  });
});

// API: Completar entrevista directamente
app.post('/entrevistas/:id/completar', requireAuth, async (req, res) => {
  const entrevistaId = req.params.id;
  const { resultado } = req.body;

  let connection;
  try {
    connection = await db.promise();
    await connection.beginTransaction();

    // Actualizar entrevista como completada
    await connection.query(
      'UPDATE entrevistas SET estatus = ?, resultado = ?, fecha_actualizacion = NOW() WHERE id = ?',
      ['completada', resultado || 'sin_definir', entrevistaId]
    );

    // Si es aprobado, agregar a candidatos activos
    if (resultado === 'aprobado') {
      // Obtener datos del usuario
      const [userData] = await connection.query(`
        SELECT e.usuario_id, u.* 
        FROM entrevistas e 
        INNER JOIN usuarios u ON e.usuario_id = u.id 
        WHERE e.id = ?
      `, [entrevistaId]);

      if (userData.length > 0) {
        const user = userData[0];
        
        // Verificar si ya existe en candidatos_activos
        const [existingCandidate] = await connection.query(
          'SELECT id FROM candidatos_activos WHERE usuario_id = ?', 
          [user.usuario_id]
        );

        if (existingCandidate.length === 0) {
          await connection.query(`
            INSERT INTO candidatos_activos (
              usuario_id, nombre, correo, telefono, direccion, puesto, 
              fecha_contratacion, estado
            ) VALUES (?, ?, ?, ?, ?, ?, NOW(), 'activo')
          `, [
            user.usuario_id, user.nombre, user.correo, user.telefono, 
            user.direccion, user.tipo_contrato
          ]);
        }
      }
    }

    await connection.commit();
    console.log(`✅ Entrevista ${entrevistaId} completada con resultado: ${resultado}`);
    
    if (req.headers.accept && req.headers.accept.includes('application/json')) {
      res.json({ 
        success: true, 
        message: 'Entrevista completada correctamente' 
      });
    } else {
      res.redirect('/dashboard?mensaje=Entrevista completada exitosamente');
    }

  } catch (error) {
    if (connection) await connection.rollback();
    console.error('❌ Error al completar entrevista:', error);
    
    if (req.headers.accept && req.headers.accept.includes('application/json')) {
      res.status(500).json({ 
        success: false, 
        message: 'Error al completar entrevista: ' + error.message 
      });
    } else {
      res.status(500).render('error', {
        message: 'Error al completar entrevista: ' + error.message,
        user: req.session.user
      });
    }
  }
});

// API: Cambiar estado de entrevista (con resultado específico)
app.put('/api/entrevistas/:id/cambiar-estado', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { estado, resultado } = req.body;

  if (!estado) {
    return res.status(400).json({ 
      success: false, 
      message: 'El estado es requerido' 
    });
  }

  let connection;
  try {
    connection = await db.promise();
    await connection.beginTransaction();

    // Actualizar entrevista
    const updateFields = ['estatus = ?'];
    const updateValues = [estado];

    // Si se proporciona resultado, incluirlo
    if (resultado) {
      updateFields.push('resultado = ?');
      updateValues.push(resultado);
    }

    // Agregar fecha de actualización
    updateFields.push('fecha_actualizacion = NOW()');
    updateValues.push(id);

    const query = `UPDATE entrevistas SET ${updateFields.join(', ')} WHERE id = ?`;
    
    const [result] = await connection.query(query, updateValues);

    if (result.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).json({ 
        success: false, 
        message: 'Entrevista no encontrada' 
      });
    }

    // Si se aprueba, mover a candidatos activos
    if (estado === 'realizada' && resultado === 'aprobado') {
      // Obtener datos del usuario
      const [userData] = await connection.query(`
        SELECT e.usuario_id, u.* 
        FROM entrevistas e 
        INNER JOIN usuarios u ON e.usuario_id = u.id 
        WHERE e.id = ?
      `, [id]);

      if (userData.length > 0) {
        const user = userData[0];
        
        // Verificar si ya existe en candidatos_activos
        const [existingCandidate] = await connection.query(
          'SELECT id FROM candidatos_activos WHERE usuario_id = ?', 
          [user.usuario_id]
        );

        if (existingCandidate.length === 0) {
          // Insertar en candidatos_activos
          await connection.query(`
            INSERT INTO candidatos_activos (
              usuario_id, 
              nombre, 
              correo, 
              telefono, 
              direccion, 
              puesto, 
              fecha_contratacion,
              estado
            ) VALUES (?, ?, ?, ?, ?, ?, NOW(), 'activo')
          `, [
            user.usuario_id,
            user.nombre,
            user.correo,
            user.telefono,
            user.direccion,
            user.tipo_contrato
          ]);
        }
      }
    }

    await connection.commit();
    
    console.log(`✅ Estado de entrevista ${id} cambiado a: ${estado}${resultado ? ` (${resultado})` : ''}`);

    res.json({ 
      success: true, 
      message: 'Estado actualizado correctamente',
      estado: estado,
      resultado: resultado || null
    });

  } catch (error) {
    if (connection) await connection.rollback();
    console.error('❌ Error al cambiar estado:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error al actualizar estado: ' + error.message 
    });
  }
});

// Rechazar entrevista directamente
app.post('/entrevistas/:id/rechazar', requireAuth, async (req, res) => {
  const entrevistaId = req.params.id;

  try {
    // Simplemente actualizar la entrevista como rechazada
    await db.promise().query(
      'UPDATE entrevistas SET estatus = ?, resultado = ?, fecha_actualizacion = NOW() WHERE id = ?',
      ['completada', 'rechazado', entrevistaId]
    );

    console.log(`✅ Entrevista ${entrevistaId} rechazada`);
    
    if (req.headers.accept && req.headers.accept.includes('application/json')) {
      res.json({ 
        success: true, 
        message: 'Entrevista rechazada' 
      });
    } else {
      res.redirect('/dashboard?mensaje=Entrevista rechazada');
    }

  } catch (error) {
    console.error('❌ Error al rechazar entrevista:', error);
    
    if (req.headers.accept && req.headers.accept.includes('application/json')) {
      res.status(500).json({ 
        success: false, 
        message: 'Error al rechazar entrevista: ' + error.message 
      });
    } else {
      res.status(500).render('error', {
        message: 'Error al rechazar entrevista: ' + error.message,
        user: req.session.user
      });
    }
  }
});

// API: Obtener entrevistas con filtros avanzados
app.get('/api/entrevistas-filtradas', requireAuth, (req, res) => {
  const { estado, fecha_desde, fecha_hasta, tipo_contrato } = req.query;
  
  let query = `
    SELECT 
      e.id,
      u.nombre as candidato,
      u.correo,
      u.telefono,
      u.tipo_contrato as puesto,
      e.fecha,
      e.hora,
      e.estatus,
      e.resultado,
      u.direccion,
      u.archivo_cv,
      CASE 
        WHEN u.archivo_cv IS NOT NULL 
        THEN CONCAT('/uploads/', u.archivo_cv)
        ELSE NULL 
      END as cv_path
    FROM entrevistas e 
    INNER JOIN usuarios u ON e.usuario_id = u.id 
    WHERE 1=1
  `;
  
  const params = [];
  
  // Filtros dinámicos
  if (estado && estado !== 'todos') {
    query += ' AND e.estatus = ?';
    params.push(estado);
  }
  
  if (fecha_desde) {
    query += ' AND DATE(e.fecha) >= ?';
    params.push(fecha_desde);
  }
  
  if (fecha_hasta) {
    query += ' AND DATE(e.fecha) <= ?';
    params.push(fecha_hasta);
  }
  
  if (tipo_contrato && tipo_contrato !== 'todos') {
    query += ' AND u.tipo_contrato = ?';
    params.push(tipo_contrato);
  }
  
  query += ' ORDER BY e.fecha DESC, e.hora DESC';
  
  db.query(query, params, (err, results) => {
    if (err) {
      console.error('❌ Error en API entrevistas filtradas:', err);
      return res.status(500).json({ 
        success: false,
        error: 'Error al obtener entrevistas filtradas' 
      });
    }
    
    res.json({
      success: true,
      data: results,
      total: results.length,
      filtros_aplicados: {
        estado: estado || 'todos',
        fecha_desde: fecha_desde || null,
        fecha_hasta: fecha_hasta || null,
        tipo_contrato: tipo_contrato || 'todos'
      }
    });
  });
});

// API: Estadísticas detalladas por período
app.get('/api/estadisticas-periodo', requireAuth, (req, res) => {
  const { fecha_desde, fecha_hasta } = req.query;
  
  let whereClause = '1=1';
  const params = [];
  
  if (fecha_desde) {
    whereClause += ' AND DATE(e.fecha) >= ?';
    params.push(fecha_desde);
  }
  
  if (fecha_hasta) {
    whereClause += ' AND DATE(e.fecha) <= ?';
    params.push(fecha_hasta);
  }
  
  const query = `
    SELECT 
      COUNT(*) as total_entrevistas,
      COUNT(CASE WHEN e.estatus = 'pendiente' THEN 1 END) as pendientes,
      COUNT(CASE WHEN e.estatus = 'completada' THEN 1 END) as completadas,
      COUNT(CASE WHEN e.estatus = 'cancelada' THEN 1 END) as canceladas,
      COUNT(CASE WHEN e.resultado = 'aprobado' THEN 1 END) as aprobadas,
      COUNT(CASE WHEN e.resultado = 'rechazado' THEN 1 END) as rechazadas,
      COUNT(CASE WHEN u.tipo_contrato = 'tiempo_completo' THEN 1 END) as tiempo_completo,
      COUNT(CASE WHEN u.tipo_contrato = 'medio_tiempo' THEN 1 END) as medio_tiempo
    FROM entrevistas e
    INNER JOIN usuarios u ON e.usuario_id = u.id
    WHERE ${whereClause}
  `;
  
  db.query(query, params, (err, results) => {
    if (err) {
      console.error('❌ Error en estadísticas por período:', err);
      return res.status(500).json({ 
        success: false,
        error: 'Error al obtener estadísticas por período' 
      });
    }
    
    const stats = results[0] || {};
    
    res.json({
      success: true,
      periodo: {
        fecha_desde: fecha_desde || 'Desde el inicio',
        fecha_hasta: fecha_hasta || 'Hasta hoy'
      },
      estadisticas: {
        total_entrevistas: stats.total_entrevistas || 0,
        pendientes: stats.pendientes || 0,
        completadas: stats.completadas || 0,
        canceladas: stats.canceladas || 0,
        aprobadas: stats.aprobadas || 0,
        rechazadas: stats.rechazadas || 0,
        tiempo_completo: stats.tiempo_completo || 0,
        medio_tiempo: stats.medio_tiempo || 0,
        tasa_aprobacion: stats.completadas ? ((stats.aprobadas / stats.completadas) * 100).toFixed(1) : 0
      }
    });
  });
});

// API: Estadísticas de entrevistas por estatus
app.get('/api/entrevistas-estadisticas', requireAuth, (req, res) => {
  const query = `
    SELECT 
      estatus,
      COUNT(*) as total,
      COUNT(CASE WHEN resultado = 'aprobado' THEN 1 END) as aprobadas,
      COUNT(CASE WHEN resultado = 'rechazado' THEN 1 END) as rechazadas
    FROM entrevistas 
    GROUP BY estatus
    UNION ALL
    SELECT 
      'TOTAL' as estatus,
      COUNT(*) as total,
      COUNT(CASE WHEN resultado = 'aprobado' THEN 1 END) as aprobadas,
      COUNT(CASE WHEN resultado = 'rechazado' THEN 1 END) as rechazadas
    FROM entrevistas
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Error al obtener estadísticas:', err);
      return res.status(500).json({ error: 'Error al obtener estadísticas' });
    }
    
    res.json(results);
  });
});

// ========================================
// FUNCIÓN AUXILIAR: Limpiar candidatos inactivos
// ========================================
app.post('/api/limpiar-candidatos-inactivos', requireAuth, async (req, res) => {
  let connection;
  try {
    connection = await db.promise();
    
    // Eliminar de candidatos_activos si no tienen entrevistas aprobadas
    const [result] = await connection.query(`
      DELETE ca FROM candidatos_activos ca
      WHERE NOT EXISTS (
        SELECT 1 FROM entrevistas e 
        WHERE e.usuario_id = ca.usuario_id 
        AND e.estatus = 'completada' 
        AND e.resultado = 'aprobado'
      )
    `);
    
    console.log(`🧹 Candidatos inactivos eliminados: ${result.affectedRows}`);
    res.json({ 
      success: true, 
      message: `${result.affectedRows} candidatos inactivos eliminados` 
    });
    
  } catch (error) {
    console.error('❌ Error al limpiar candidatos:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error al limpiar candidatos inactivos' 
    });
  }
});

// Ruta específica que registra y redirige al dashboard
app.post('/candidatos/registrar-y-regresar', requireAuth, (req, res) => {
    // Tu lógica actual para guardar el candidato
    // ... código de registro ...
    
    // Redirigir al dashboard en lugar de a la lista de candidatos
    res.redirect('/dashboard?mensaje=Candidato registrado exitosamente');
});

// Obtener una entrevista (para editar)
app.get("/entrevistas/:id", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT * FROM entrevistas WHERE id = ?", [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: "No encontrada" });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Error en el servidor");
  }
});

// Editar entrevista
app.put("/entrevistas/:id", async (req, res) => {
  const { fecha, hora } = req.body;
  try {
    const [result] = await db.query(
      "UPDATE entrevistas SET fecha = ?, hora = ? WHERE id = ?",
      [fecha, hora, req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: "No encontrada" });
    res.json({ message: "Entrevista actualizada" });
  } catch (err) {
    console.error(err);
    res.status(500).send("Error al actualizar");
  }
});

// Reprogramar entrevista
app.put("/entrevistas/:id/reprogramar", async (req, res) => {
  const { fecha, hora } = req.body;
  try {
    const [result] = await db.query(
      "UPDATE entrevistas SET fecha = ?, hora = ? WHERE id = ?",
      [fecha, hora, req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: "No encontrada" });
    res.json({ message: "Entrevista reprogramada" });
  } catch (err) {
    console.error(err);
    res.status(500).send("Error al reprogramar");
  }
});

// Cambiar estado de entrevista y decidir si pasa a usuarios
app.post('/entrevistas/:id/completar', async (req, res) => {
  const { id } = req.params;
  const { decision } = req.body; // <-- debe venir 'aprobado' o 'rechazado'

  console.log(`Entrevista ${id} completada con resultado:`, decision);

  try {
    await db.query(
      "UPDATE entrevistas SET estatus = 'completada', resultado = ? WHERE id = ?",
      [decision, id]
    );

    if (decision === 'aprobado') {
      const [rows] = await db.query(
        `SELECT u.id AS usuario_id, u.nombre, u.apellido, u.email, u.archivo_cv
         FROM entrevistas e
         JOIN usuarios u ON u.id = e.usuario_id
         WHERE e.id = ?`, [id]
      );

      if (rows.length > 0) {
        const usuario = rows[0];
        await db.query(
          `INSERT INTO candidatos (usuario_id, nombre, apellido, email, archivo_cv, estatus)
           VALUES (?, ?, ?, ?, ?, 'activo')`,
          [usuario.usuario_id, usuario.nombre, usuario.apellido, usuario.email, usuario.archivo_cv]
        );
      }
    }

    res.json({ success: true, message: `Entrevista ${id} completada con resultado ${decision}` });
  } catch (err) {
    console.error("Error al completar entrevista:", err);
    res.status(500).json({ success: false, error: "Error al completar entrevista" });
  }
});

// Agregar esta ruta en tu server.js, después de las otras rutas de candidatos

// ✅ NUEVA RUTA: Eliminar candidato (API unificada)
app.delete('/api/candidatos/:id', requireAuth, async (req, res) => {
  const candidatoId = req.params.id;
  
  if (!candidatoId || isNaN(candidatoId)) {
    return res.status(400).json({
      success: false,
      message: 'ID de candidato no válido'
    });
  }

  let connection;
  try {
    connection = await db.promise();
    await connection.beginTransaction();
    
    // Verificar que el candidato existe
    const [checkResult] = await connection.query(
      'SELECT id, nombre FROM usuarios WHERE id = ?', 
      [candidatoId]
    );
    
    if (checkResult.length === 0) {
      await connection.rollback();
      return res.status(404).json({ 
        success: false, 
        message: 'Candidato no encontrado' 
      });
    }
    
    const candidatoNombre = checkResult[0].nombre;
    
    // Eliminar en orden correcto para evitar problemas de foreign key
    
    // 1. Eliminar de candidatos_activos
    await connection.query('DELETE FROM candidatos_activos WHERE usuario_id = ?', [candidatoId]);
    
    // 2. Eliminar entrevistas relacionadas
    await connection.query('DELETE FROM entrevistas WHERE usuario_id = ?', [candidatoId]);
    
    // 3. Eliminar usuario
    const [deleteResult] = await connection.query('DELETE FROM usuarios WHERE id = ?', [candidatoId]);
    
    if (deleteResult.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).json({ 
        success: false, 
        message: 'No se pudo eliminar el candidato' 
      });
    }
    
    await connection.commit();
    
    console.log(`✅ Candidato ${candidatoId} (${candidatoNombre}) eliminado completamente via API`);
    
    res.json({ 
      success: true, 
      message: `Candidato ${candidatoNombre} eliminado correctamente` 
    });
    
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('❌ Error al eliminar candidato via API:', error);
    
    res.status(500).json({ 
      success: false, 
      message: 'Error al eliminar candidato: ' + error.message 
    });
  }
});

// ========================================
// RUTAS PARA GESTIÓN DE ENTREVISTAS
// ========================================

// Cambiar estado de una entrevista (ACTUALIZADO)
app.put('/api/entrevistas/:id/estado', async (req, res) => {
  try {
    const { id } = req.params;
    const { estatus, resultado } = req.body;

    if (!id || !estatus) {
      return res.status(400).json({ 
        success: false, 
        error: 'ID de entrevista y estado son requeridos' 
      });
    }

    // Actualizar el estado en la base de datos
    const query = `
      UPDATE entrevistas 
      SET estatus = ?, resultado = ?, fecha_actualizacion = NOW()
      WHERE id = ?
    `;
    
    const [result] = await db.execute(query, [estatus, resultado || estatus, id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Entrevista no encontrada' 
      });
    }

    res.json({ 
      success: true, 
      message: `Estado actualizado a ${estatus}` 
    });

  } catch (error) {
    console.error('Error al cambiar estado de entrevista:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Error interno del servidor' 
    });
  }
});

// Aprobar entrevista y mover candidato a activos
app.put('/api/entrevistas/:id/aprobar', async (req, res) => {
  try {
    const { id } = req.params;

    // Obtener datos de la entrevista
    const [entrevistaResult] = await db.execute(
      'SELECT * FROM entrevistas WHERE id = ?', 
      [id]
    );

    if (entrevistaResult.length === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Entrevista no encontrada' 
      });
    }

    const entrevista = entrevistaResult[0];

    // Insertar en candidatos_activos
    const insertQuery = `
      INSERT INTO candidatos_activos 
      (nombre, correo, telefono, direccion, tipo_contrato, archivo_cv, fecha_registro)
      VALUES (?, ?, ?, ?, ?, ?, NOW())
    `;

    await db.execute(insertQuery, [
      entrevista.candidato,
      entrevista.correo,
      entrevista.telefono,
      entrevista.direccion,
      entrevista.puesto, // Usar puesto como tipo_contrato
      entrevista.archivo_cv
    ]);

    // Actualizar estado de la entrevista
    await db.execute(
      'UPDATE entrevistas SET estatus = ?, resultado = ? WHERE id = ?',
      ['completada', 'aprobado', id]
    );

    res.json({ 
      success: true, 
      message: 'Candidato aprobado y movido a activos' 
    });

  } catch (error) {
    console.error('Error al aprobar entrevista:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Error interno del servidor' 
    });
  }
});

// Ruta para mostrar formulario de reprogramación
app.get('/entrevistas/:id/reprogramar', async (req, res) => {
  try {
    const { id } = req.params;
    
    const [entrevistaResult] = await db.execute(
      'SELECT * FROM entrevistas WHERE id = ?', 
      [id]
    );

    if (entrevistaResult.length === 0) {
      return res.status(404).render('error', { 
        message: 'Entrevista no encontrada' 
      });
    }

    const entrevista = entrevistaResult[0];
    
    res.render('reprogramar-entrevista', { 
      entrevista,
      title: 'Reprogramar Entrevista',
      csrfToken: req.csrfToken ? req.csrfToken() : ''
    });

  } catch (error) {
    console.error('Error al cargar formulario de reprogramación:', error);
    res.status(500).render('error', { 
      message: 'Error interno del servidor' 
    });
  }
});

// Procesar reprogramación de entrevista
app.post('/entrevistas/:id/reprogramar', async (req, res) => {
  try {
    const { id } = req.params;
    const { fecha, hora, candidato, correo, telefono, direccion, puesto } = req.body;

    // Validar datos requeridos
    if (!fecha || !hora || !candidato || !correo) {
      return res.status(400).json({ 
        success: false, 
        error: 'Todos los campos requeridos deben completarse' 
      });
    }

    // Actualizar la entrevista
    const updateQuery = `
      UPDATE entrevistas 
      SET fecha = ?, hora = ?, candidato = ?, correo = ?, telefono = ?, 
          direccion = ?, puesto = ?, estatus = 'reprogramada', 
          fecha_actualizacion = NOW()
      WHERE id = ?
    `;

    const [result] = await db.execute(updateQuery, [
      fecha, hora, candidato, correo, telefono || '', 
      direccion || '', puesto || '', id
    ]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ 
        success: false, 
        error: 'Entrevista no encontrada' 
      });
    }

    res.json({ 
      success: true, 
      message: 'Entrevista reprogramada correctamente' 
    });

  } catch (error) {
    console.error('Error al reprogramar entrevista:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Error interno del servidor' 
    });
  }
});

// Eliminar entrevista
app.delete('/api/entrevistas/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const [result] = await db.execute(
      'DELETE FROM entrevistas WHERE id = ?', 
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ 
        success: false, 
        message: 'Entrevista no encontrada' 
      });
    }

    res.json({ 
      success: true, 
      message: 'Entrevista eliminada correctamente' 
    });

  } catch (error) {
    console.error('Error al eliminar entrevista:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error interno del servidor' 
    });
  }
});

// Eliminar candidato activo
app.delete('/api/candidatos/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Eliminar entrevistas asociadas primero
    await db.execute(
      'DELETE FROM entrevistas WHERE correo = (SELECT correo FROM candidatos_activos WHERE id = ?)',
      [id]
    );

    // Eliminar candidato
    const [result] = await db.execute(
      'DELETE FROM candidatos_activos WHERE id = ?', 
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ 
        success: false, 
        message: 'Candidato no encontrado' 
      });
    }

    res.json({ 
      success: true, 
      message: 'Candidato y sus entrevistas eliminados correctamente' 
    });

  } catch (error) {
    console.error('Error al eliminar candidato:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error interno del servidor' 
    });
  }
});

// ========================================
// RUTAS FALTANTES PARA EL DASHBOARD
// ========================================

// 1. Ruta POST para actualizar estado de entrevista (la que falta)
app.post('/api/entrevistas/:id/estado', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { estado } = req.body;

    if (!id || !estado) {
      return res.status(400).json({ 
        success: false, 
        message: 'ID de entrevista y estado son requeridos' 
      });
    }

    let connection;
    try {
      connection = await db.promise();
      await connection.beginTransaction();

      // Obtener datos de la entrevista
      const [entrevistaData] = await connection.query(
        'SELECT * FROM entrevistas WHERE id = ?', 
        [id]
      );

      if (entrevistaData.length === 0) {
        await connection.rollback();
        return res.status(404).json({ 
          success: false, 
          message: 'Entrevista no encontrada' 
        });
      }

      const entrevista = entrevistaData[0];

      // Actualizar estado
      if (estado === 'aprobado' || estado === 'rechazado') {
        // Es un resultado final
        await connection.query(
          'UPDATE entrevistas SET estatus = ?, resultado = ?, fecha_actualizacion = NOW() WHERE id = ?',
          ['completada', estado, id]
        );

        // Si se aprueba, crear usuario y candidato activo
        if (estado === 'aprobado') {
          let usuarioId = entrevista.usuario_id;

          // Crear usuario si no existe
          if (!usuarioId) {
            const [usuarioResult] = await connection.query(`
              INSERT INTO usuarios (nombre, correo, telefono, direccion, tipo_contrato, archivo_cv)
              VALUES (?, ?, ?, ?, ?, ?)
            `, [
              entrevista.nombre,
              entrevista.correo,
              entrevista.telefono,
              entrevista.direccion || '',
              entrevista.tipo_contrato || 'tiempo_completo',
              entrevista.archivo_cv
            ]);

            usuarioId = usuarioResult.insertId;

            // Actualizar entrevista con usuario_id
            await connection.query(
              'UPDATE entrevistas SET usuario_id = ? WHERE id = ?',
              [usuarioId, id]
            );
          }

          // Agregar a candidatos activos
          await connection.query(`
            INSERT IGNORE INTO candidatos_activos 
            (usuario_id, nombre, correo, telefono, direccion, puesto, fecha_contratacion, estado)
            VALUES (?, ?, ?, ?, ?, ?, NOW(), 'activo')
          `, [
            usuarioId,
            entrevista.nombre,
            entrevista.correo,
            entrevista.telefono,
            entrevista.direccion || '',
            entrevista.tipo_contrato || 'tiempo_completo'
          ]);
        }
      } else {
        // Es un cambio de estatus normal
        await connection.query(
          'UPDATE entrevistas SET estatus = ?, fecha_actualizacion = NOW() WHERE id = ?',
          [estado, id]
        );
      }

      await connection.commit();
      
      console.log(`✅ Estado de entrevista ${id} actualizado a: ${estado}`);

      res.json({ 
        success: true, 
        message: 'Estado actualizado correctamente',
        estado: estado
      });

    } catch (error) {
      if (connection) await connection.rollback();
      throw error;
    }

  } catch (error) {
    console.error('❌ Error al actualizar estado:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error al actualizar estado: ' + error.message 
    });
  }
});

// 2. Ruta PUT para reprogramar entrevista (compatible con el dashboard)
app.put('/api/entrevistas/:id/reprogramar', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { fecha, hora, motivo, notificar } = req.body;

    if (!fecha || !hora) {
      return res.status(400).json({ 
        success: false, 
        message: 'Fecha y hora son requeridos' 
      });
    }

    let connection;
    try {
      connection = await db.promise();
      await connection.beginTransaction();

      // Actualizar la entrevista
      const [result] = await connection.query(`
        UPDATE entrevistas 
        SET fecha = ?, hora = ?, estatus = 'reprogramada', fecha_actualizacion = NOW()
        WHERE id = ?
      `, [fecha, hora, id]);

      if (result.affectedRows === 0) {
        await connection.rollback();
        return res.status(404).json({ 
          success: false, 
          message: 'Entrevista no encontrada' 
        });
      }

      // Aquí podrías agregar lógica para enviar notificación si notificar = true
      if (notificar) {
        console.log(`📧 Notificación pendiente para entrevista ${id}: ${motivo}`);
      }

      await connection.commit();
      
      console.log(`✅ Entrevista ${id} reprogramada para ${fecha} a las ${hora}`);

      res.json({ 
        success: true, 
        message: 'Entrevista reprogramada correctamente' 
      });

    } catch (error) {
      if (connection) await connection.rollback();
      throw error;
    }

  } catch (error) {
    console.error('❌ Error al reprogramar entrevista:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error al reprogramar entrevista: ' + error.message 
    });
  }
});

// 3. Ruta para descargar CV
app.get('/api/descargar-cv/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    // Obtener información del archivo CV
    const [entrevistaData] = await db.promise().query(
      'SELECT archivo_cv, nombre FROM entrevistas WHERE id = ? AND archivo_cv IS NOT NULL', 
      [id]
    );

    if (entrevistaData.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: 'CV no encontrado' 
      });
    }

    const { archivo_cv, nombre } = entrevistaData[0];
    const filePath = path.join(__dirname, 'uploads', archivo_cv);

    // Verificar que el archivo existe
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ 
        success: false, 
        message: 'Archivo CV no encontrado en el servidor' 
      });
    }

    // Configurar headers para descarga
    res.setHeader('Content-Disposition', `attachment; filename="CV_${nombre}_${archivo_cv}"`);
    res.setHeader('Content-Type', 'application/pdf');

    // Enviar el archivo
    res.sendFile(filePath, (err) => {
      if (err) {
        console.error('Error al enviar CV:', err);
        if (!res.headersSent) {
          res.status(500).json({ 
            success: false, 
            message: 'Error al descargar CV' 
          });
        }
      } else {
        console.log(`✅ CV descargado: ${archivo_cv} para ${nombre}`);
      }
    });

  } catch (error) {
    console.error('❌ Error al descargar CV:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error al descargar CV: ' + error.message 
    });
  }
});

// 4. Ruta corregida para entrevistas pendientes (compatible con el dashboard)
app.get('/api/entrevistas-pendientes', requireAuth, (req, res) => {
  const query = `
    SELECT 
      e.id,
      COALESCE(e.nombre, u.nombre) as candidato,
      COALESCE(e.correo, u.correo) as correo,
      COALESCE(e.telefono, u.telefono) as telefono,
      COALESCE(e.tipo_contrato, u.tipo_contrato, 'tiempo_completo') as puesto,
      e.fecha,
      e.hora,
      e.estatus,
      e.resultado,
      COALESCE(e.direccion, u.direccion) as direccion,
      e.archivo_cv,
      CASE 
        WHEN e.archivo_cv IS NOT NULL 
        THEN CONCAT('/uploads/', e.archivo_cv)
        ELSE NULL 
      END as cv_path
    FROM entrevistas e 
    LEFT JOIN usuarios u ON e.usuario_id = u.id 
    ORDER BY 
      CASE e.estatus
        WHEN 'pendiente' THEN 1
        WHEN 'reprogramada' THEN 2  
        WHEN 'realizada' THEN 3
        WHEN 'completada' THEN 4
        WHEN 'cancelada' THEN 5
        ELSE 6
      END,
      e.fecha ASC, e.hora ASC
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Error en API entrevistas pendientes:', err);
      return res.status(500).json({ 
        success: false,
        message: 'Error al obtener entrevistas' 
      });
    }
    
    console.log(`📅 Entrevistas encontradas: ${results.length}`);
    res.json(results);
  });
});

// 5. Añadir el módulo fs si no está importado
const fs = require('fs');

// Ruta POST para crear una nueva entrevista

app.post('/entrevistas/nueva', upload.single('archivo_cv'), (req, res) => {
  const { nombre, correo, telefono, direccion, tipo_contrato, fecha, hora, notas } = req.body;
  const archivo_cv = req.file ? req.file.filename : null;

  const sql = `
    INSERT INTO entrevistas 
    (nombre, correo, telefono, direccion, tipo_contrato, archivo_cv, fecha, hora, notas)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  db.query(sql, [nombre, correo, telefono, direccion, tipo_contrato, archivo_cv, fecha, hora, notas], (err, result) => {
    if (err) {
      console.error("❌ Error al guardar entrevista:", err);
      return res.status(500).send("Error al registrar entrevista.");
    }

    // 👇 después de guardar, redirigimos a entrevistas pendientes
    res.redirect('/dashboard');
  });
});

// Mostrar dashboard
app.get("/dashboard", async (req, res) => {
  try {
    const [pendientes] = await db.query("SELECT COUNT(*) AS total FROM entrevistas WHERE estatus = 'pendiente'");
    const [realizadas] = await db.query("SELECT COUNT(*) AS total FROM entrevistas WHERE estatus = 'realizada'");
    const [aprobados]  = await db.query("SELECT COUNT(*) AS total FROM entrevistas WHERE resultado = 'aprobado'");
    const [rechazados] = await db.query("SELECT COUNT(*) AS total FROM entrevistas WHERE resultado = 'rechazado'");

    res.render("admin/dashboard", {
      pendientes: pendientes[0].total,
      realizadas: realizadas[0].total,
      aprobados: aprobados[0].total,
      rechazados: rechazados[0].total
    });
  } catch (err) {
    console.error("❌ Error al cargar dashboard:", err);
    res.status(500).send("Error al cargar dashboard.");
  }
});


app.get("/entrevistas/pendientes", async (req, res) => {
  try {
    const [entrevistas] = await db.query("SELECT * FROM vista_entrevistas_pendientes");
    res.render("entrevistas_pendientes", { entrevistas });
  } catch (err) {
    console.error("❌ Error al obtener entrevistas:", err);
    res.status(500).send("Error al cargar entrevistas.");
  }
});

// En tu server.js, modifica estas consultas para formatear las fechas correctamente:

// API para entrevistas pendientes (CORREGIDA)
app.get('/api/entrevistas-pendientes', requireAuth, (req, res) => {
  const query = `
    SELECT 
      e.id,
      COALESCE(e.nombre, u.nombre) as candidato,
      COALESCE(e.correo, u.correo) as correo,
      COALESCE(e.telefono, u.telefono) as telefono,
      COALESCE(e.tipo_contrato, u.tipo_contrato, 'tiempo_completo') as puesto,
      DATE_FORMAT(e.fecha, '%Y-%m-%d') as fecha,  -- ✅ Formato consistente
      TIME_FORMAT(e.hora, '%H:%i') as hora,      -- ✅ Formato de hora limpio
      e.estatus,
      e.resultado,
      COALESCE(e.direccion, u.direccion) as direccion,
      e.archivo_cv,
      CASE 
        WHEN e.archivo_cv IS NOT NULL 
        THEN CONCAT('/uploads/', e.archivo_cv)
        ELSE NULL 
      END as cv_path,
      DATEDIFF(e.fecha, CURDATE()) as dias_hasta_entrevista, -- ✅ Para debugging
      CASE 
        WHEN DATE(e.fecha) = CURDATE() THEN 'hoy'
        WHEN DATE(e.fecha) = DATE_ADD(CURDATE(), INTERVAL 1 DAY) THEN 'mañana'
        WHEN DATE(e.fecha) < CURDATE() THEN 'pasada'
        ELSE 'futura'
      END as categoria_fecha -- ✅ Para debugging
    FROM entrevistas e 
    LEFT JOIN usuarios u ON e.usuario_id = u.id 
    WHERE e.fecha IS NOT NULL -- ✅ Filtrar fechas nulas
    ORDER BY 
      CASE e.estatus
        WHEN 'pendiente' THEN 1
        WHEN 'reprogramada' THEN 2  
        WHEN 'realizada' THEN 3
        WHEN 'completada' THEN 4
        WHEN 'cancelada' THEN 5
        ELSE 6
      END,
      e.fecha ASC, e.hora ASC
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Error en API entrevistas pendientes:', err);
      return res.status(500).json({ 
        success: false,
        message: 'Error al obtener entrevistas' 
      });
    }
    
    // ✅ Log para debugging
    console.log(`📅 Entrevistas encontradas: ${results.length}`);
    if (results.length > 0) {
      console.log('Primera entrevista para debug:', {
        id: results[0].id,
        candidato: results[0].candidato,
        fecha: results[0].fecha,
        hora: results[0].hora,
        tipo_fecha: typeof results[0].fecha,
        categoria: results[0].categoria_fecha
      });
    }
    
    res.json(results);
  });
});

// Ruta para obtener entrevistas de hoy (CORREGIDA)
app.get('/api/entrevistas-hoy', requireAuth, (req, res) => {
  const query = `
    SELECT 
      e.id,
      COALESCE(e.nombre, u.nombre) as candidato,
      DATE_FORMAT(e.fecha, '%Y-%m-%d') as fecha,  -- ✅ Formato consistente
      TIME_FORMAT(e.hora, '%H:%i') as hora,      -- ✅ Formato de hora
      COALESCE(e.tipo_contrato, u.tipo_contrato, 'tiempo_completo') as puesto,
      e.estatus
    FROM entrevistas e
    LEFT JOIN usuarios u ON e.usuario_id = u.id
    WHERE DATE(e.fecha) = CURDATE()  -- ✅ Comparación de fecha limpia
    AND e.fecha IS NOT NULL
    ORDER BY e.hora ASC
  `;
  
  db.query(query, (err, rows) => {
    if (err) {
      console.error('❌ Error al obtener entrevistas de hoy:', err);
      return res.status(500).json({ error: 'Error interno del servidor' });
    }
    
    console.log(`📅 Entrevistas de hoy encontradas: ${rows.length}`);
    if (rows.length > 0) {
      console.log('Primera entrevista de hoy para debug:', {
        candidato: rows[0].candidato,
        fecha: rows[0].fecha,
        hora: rows[0].hora,
        tipo_fecha: typeof rows[0].fecha
      });
    }
    
    res.json(rows);
  });
});

// ✅ NUEVA: Función auxiliar para validar y limpiar fechas antes de insertar en BD
function validarFechaParaDB(fecha, hora = null) {
  if (!fecha) return null;
  
  try {
    // Si es un string, intentar parsearlo
    let fechaObj;
    if (typeof fecha === 'string') {
      // Limpiar formato
      fecha = fecha.trim();
      
      // Si ya está en formato YYYY-MM-DD, usarlo directamente
      if (fecha.match(/^\d{4}-\d{2}-\d{2}$/)) {
        fechaObj = new Date(fecha + 'T00:00:00');
      } else {
        fechaObj = new Date(fecha);
      }
    } else {
      fechaObj = new Date(fecha);
    }
    
    // Validar que la fecha sea válida
    if (isNaN(fechaObj.getTime())) {
      console.error('❌ Fecha inválida:', fecha);
      return null;
    }
    
    // Formatear para MySQL
    const year = fechaObj.getFullYear();
    const month = String(fechaObj.getMonth() + 1).padStart(2, '0');
    const day = String(fechaObj.getDate()).padStart(2, '0');
    
    const fechaMySQL = `${year}-${month}-${day}`;
    
    // Si se proporciona hora, validarla también
    let horaMySQL = null;
    if (hora) {
      // Validar formato de hora (HH:MM o HH:MM:SS)
      if (hora.match(/^\d{2}:\d{2}(:\d{2})?$/)) {
        horaMySQL = hora.length === 5 ? hora + ':00' : hora;
      }
    }
    
    return {
      fecha: fechaMySQL,
      hora: horaMySQL,
      fechaObj: fechaObj
    };
    
  } catch (error) {
    console.error('❌ Error al validar fecha:', error);
    return null;
  }
}

// Ejemplo de uso en tus rutas de registro:
app.post('/registrar-entrevista-completo', upload.single('cv'), async (req, res) => {
  const { nombre, correo, telefono, direccion, fecha, hora } = req.body;
  
  // ✅ Validar fecha antes de insertar
  const fechaValidada = validarFechaParaDB(fecha, hora);
  if (!fechaValidada) {
    return res.status(400).json({
      success: false,
      message: 'Fecha u hora inválida'
    });
  }
  
  try {
    const query = `
      INSERT INTO entrevistas (
        nombre, correo, telefono, direccion, tipo_contrato, archivo_cv,
        fecha, hora, estatus, resultado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', 'sin_definir')
    `;
    
    await db.promise().query(query, [
      nombre, correo, telefono, direccion, 'tiempo_completo', 
      req.file ? req.file.filename : null,
      fechaValidada.fecha,  // ✅ Fecha validada
      fechaValidada.hora    // ✅ Hora validada
    ]);
    
    console.log(`✅ Entrevista registrada: ${nombre} - Fecha: ${fechaValidada.fecha} ${fechaValidada.hora}`);
    
    res.json({
      success: true,
      message: 'Entrevista registrada exitosamente'
    });
    
  } catch (error) {
    console.error('❌ Error al registrar entrevista:', error);
    res.status(500).json({
      success: false,
      message: 'Error al registrar entrevista'
    });
  }
});

app.get('/entrevistas-pendientes/json', (req, res) => {
  db.query("SELECT * FROM entrevistas WHERE estatus = 'pendiente'", (err, results) => {
    if (err) return res.status(500).send("Error al consultar entrevistas.");
    res.json(results);
  });
});

// ========================================
// INICIAR SERVIDOR
// ========================================

app.listen(PORT, () => {
  console.log(`✅ Servidor corriendo en: http://localhost:${PORT}`);
  console.log(`📊 Dashboard: http://localhost:${PORT}/dashboard`);
  console.log(`🔐 Login: http://localhost:${PORT}/login`);
});

module.exports = app;
