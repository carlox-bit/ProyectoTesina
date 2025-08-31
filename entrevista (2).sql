-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Servidor: 127.0.0.1
-- Tiempo de generación: 28-08-2025 a las 19:40:32
-- Versión del servidor: 10.4.32-MariaDB
-- Versión de PHP: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Base de datos: `entrevista`
--

DELIMITER $$
--
-- Procedimientos
--
CREATE DEFINER=`root`@`localhost` PROCEDURE `AprobarEntrevista` (IN `p_entrevista_id` INT)   BEGIN
    DECLARE v_usuario_id INT;
    DECLARE v_candidato_id INT;
    DECLARE v_nombre VARCHAR(100);
    DECLARE v_correo VARCHAR(150);
    DECLARE v_telefono VARCHAR(20);
    DECLARE v_direccion TEXT;
    DECLARE v_tipo_contrato VARCHAR(50);
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;
    
    -- Actualizar entrevista
    UPDATE entrevistas 
    SET estatus = 'realizada', resultado = 'aprobado', fecha_actualizacion = NOW()
    WHERE id = p_entrevista_id;
    
    -- Obtener datos según el tipo de entrevista (directa o via usuario)
    SELECT 
        e.usuario_id, 
        e.candidato_id,
        COALESCE(c.nombre, u.nombre) as nombre,
        COALESCE(c.email, c.correo, u.correo) as correo,
        COALESCE(c.telefono, u.telefono) as telefono,
        COALESCE(c.direccion, u.direccion) as direccion,
        COALESCE(c.puesto, u.tipo_contrato) as tipo_contrato
    INTO v_usuario_id, v_candidato_id, v_nombre, v_correo, v_telefono, v_direccion, v_tipo_contrato
    FROM entrevistas e
    LEFT JOIN candidatos c ON e.candidato_id = c.id
    LEFT JOIN usuarios u ON e.usuario_id = u.id
    WHERE e.id = p_entrevista_id;
    
    -- Actualizar estado del candidato a contratado si es directo
    IF v_candidato_id IS NOT NULL THEN
        UPDATE candidatos SET estado = 'contratado' WHERE id = v_candidato_id;
    END IF;
    
    -- Insertar en candidatos_activos si no existe
    INSERT IGNORE INTO candidatos_activos 
    (usuario_id, candidato_id, nombre, correo, telefono, direccion, puesto, estado)
    VALUES 
    (v_usuario_id, v_candidato_id, v_nombre, v_correo, v_telefono, v_direccion, v_tipo_contrato, 'activo');
    
    -- Registrar en logs
    INSERT INTO logs_sistema (accion, usuario, fecha)
    VALUES (CONCAT('Entrevista aprobada ID: ', p_entrevista_id), 'Sistema', NOW());
    
    COMMIT;
END$$

CREATE DEFINER=`root`@`localhost` PROCEDURE `LimpiarDatosAntiguos` ()   BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;
    
    -- Eliminar entrevistas canceladas de más de 6 meses
    DELETE FROM entrevistas 
    WHERE estatus = 'cancelada' 
    AND fecha < DATE_SUB(CURDATE(), INTERVAL 6 MONTH);
    
    -- Marcar como inactivos candidatos sin actividad reciente
    UPDATE candidatos_activos 
    SET estado = 'inactivo' 
    WHERE fecha_contratacion < DATE_SUB(CURDATE(), INTERVAL 1 YEAR)
    AND estado = 'activo';
    
    -- Registrar limpieza en logs
    INSERT INTO logs_sistema (accion, usuario, fecha)
    VALUES ('Limpieza automática de datos antiguos ejecutada', 'Sistema', NOW());
    
    COMMIT;
END$$

DELIMITER ;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `administradores`
--

CREATE TABLE `administradores` (
  `id` int(11) NOT NULL,
  `nombre` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `password` varchar(255) NOT NULL,
  `rol` enum('admin','moderador','usuario') DEFAULT 'admin',
  `fecha_registro` timestamp NOT NULL DEFAULT current_timestamp(),
  `activo` tinyint(1) DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Volcado de datos para la tabla `administradores`
--

INSERT INTO `administradores` (`id`, `nombre`, `email`, `password`, `rol`, `fecha_registro`, `activo`) VALUES
(1, 'Carlos Admin', 'carlos@empresa.com', '$2b$10$FPEAg2Pn6P1oQm0iUTHyV.V4t89SNDMRGjHSAtRRjZpMWiO4eodaO', 'admin', '2025-08-19 12:00:00', 1);

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `candidatos`
--

CREATE TABLE `candidatos` (
  `id` int(11) NOT NULL,
  `nombre` varchar(255) NOT NULL,
  `email` varchar(255) NOT NULL,
  `correo` varchar(255) DEFAULT NULL,
  `telefono` varchar(50) DEFAULT NULL,
  `puesto` varchar(100) DEFAULT NULL,
  `experiencia` varchar(50) DEFAULT NULL,
  `salario_esperado` decimal(10,2) DEFAULT NULL,
  `ubicacion` varchar(255) DEFAULT NULL,
  `direccion` varchar(255) DEFAULT NULL,
  `linkedin` varchar(500) DEFAULT NULL,
  `archivo_cv` varchar(255) DEFAULT NULL,
  `habilidades` text DEFAULT NULL,
  `notas` text DEFAULT NULL,
  `estado` enum('activo','en_proceso','contratado','rechazado','inactivo') DEFAULT 'activo',
  `fecha_registro` timestamp NOT NULL DEFAULT current_timestamp(),
  `fecha_actualizacion` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `creado_por` int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `candidatos_activos`
--

CREATE TABLE `candidatos_activos` (
  `id` int(11) NOT NULL,
  `usuario_id` int(11) DEFAULT NULL,
  `candidato_id` int(11) DEFAULT NULL,
  `nombre` varchar(100) NOT NULL,
  `correo` varchar(150) NOT NULL,
  `telefono` varchar(20) NOT NULL,
  `direccion` text DEFAULT NULL,
  `puesto` varchar(100) NOT NULL,
  `fecha_contratacion` timestamp NOT NULL DEFAULT current_timestamp(),
  `estado` enum('activo','inactivo','suspendido') DEFAULT 'activo',
  `notas_adicionales` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Volcado de datos para la tabla `candidatos_activos`
--

INSERT INTO `candidatos_activos` (`id`, `usuario_id`, `candidato_id`, `nombre`, `correo`, `telefono`, `direccion`, `puesto`, `fecha_contratacion`, `estado`, `notas_adicionales`) VALUES
(5, 7, NULL, 'Carlos Alejandro Cervantes Sanginez', 'carlitos@gmail.com', '5615311840', 'AV. SAN CARLOS', 'tiempo_completo', '2025-08-28 07:05:32', 'activo', NULL);

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `entrevistas`
--

CREATE TABLE `entrevistas` (
  `id` int(11) NOT NULL,
  `nombre_candidato` varchar(255) NOT NULL,
  `nombre` varchar(100) DEFAULT NULL,
  `correo` varchar(100) DEFAULT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `direccion` varchar(255) DEFAULT NULL,
  `tipo_contrato` enum('tiempo_completo','medio_tiempo') DEFAULT NULL,
  `archivo_cv` varchar(255) DEFAULT NULL,
  `usuario_id` int(11) DEFAULT NULL,
  `candidato_id` int(11) DEFAULT NULL,
  `fecha` date NOT NULL,
  `hora` time NOT NULL,
  `estatus` enum('pendiente','realizada','cancelada','reprogramada') DEFAULT 'pendiente',
  `resultado` enum('aprobado','rechazado','sin_definir') DEFAULT 'sin_definir',
  `notas` text DEFAULT NULL,
  `fecha_actualizacion` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `fecha_creacion` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Volcado de datos para la tabla `entrevistas`
--

INSERT INTO `entrevistas` (`id`, `nombre_candidato`, `nombre`, `correo`, `telefono`, `direccion`, `tipo_contrato`, `archivo_cv`, `usuario_id`, `candidato_id`, `fecha`, `hora`, `estatus`, `resultado`, `notas`, `fecha_actualizacion`, `fecha_creacion`) VALUES
(6, '', 'rocio sanginez', 'rociosan@gmail.com', '5836271648', 'san carlos', 'medio_tiempo', 'c156553713ab3e601c54ea3bc87f96dd', NULL, NULL, '2025-08-27', '12:00:00', 'reprogramada', NULL, NULL, '2025-08-28 05:46:18', '2025-08-28 01:24:14'),
(7, '', 'Maurcio cervantes sanginez', 'mauricio@gmail.com', '5559242337', 'AV. SAN CARLOS 0, 0', 'medio_tiempo', '8eac04073b2d4bbd958852b6aab341d8', NULL, NULL, '2025-08-28', '16:51:00', 'reprogramada', 'sin_definir', '', '2025-08-28 06:05:02', '2025-08-28 05:51:23'),
(11, '', 'Maurcio cervantes sanginez', 'marcos@gmail.com', '5617568439', 'texococo', 'tiempo_completo', '85ef78f74cf8807980606e439daaef0d', NULL, NULL, '2025-08-28', '11:00:00', 'pendiente', 'sin_definir', NULL, '2025-08-28 06:41:09', '2025-08-28 06:41:09'),
(12, '', 'Carlos Alejandro Cervantes Sanginez', 'carlitos@gmail.com', '5615311840', 'AV. SAN CARLOS', 'tiempo_completo', '7e97e28a3bd787fd1e683efaa269932b', 7, NULL, '2025-08-29', '13:00:00', '', 'aprobado', NULL, '2025-08-28 07:05:32', '2025-08-28 07:03:34'),
(13, '', 'Saul Contreras', 'saul@gmail.com', '5837263458', 'ARA 2', 'medio_tiempo', 'a87ef993de2a3b129d3f9d37faab6751', NULL, NULL, '2025-08-29', '15:04:00', 'pendiente', 'sin_definir', '', '2025-08-28 07:05:00', '2025-08-28 07:05:00'),
(14, '', 'Carlos Alejandro Cervantes Sanginez', 'carlitos@gmail.com', '5615311840', 'AV. SAN CARLOS', 'tiempo_completo', '96e8ff95592e94517bd4101899ee6cd3', NULL, NULL, '2025-08-28', '13:00:00', 'pendiente', 'sin_definir', NULL, '2025-08-28 17:38:28', '2025-08-28 17:38:28');

--
-- Disparadores `entrevistas`
--
DELIMITER $$
CREATE TRIGGER `tr_entrevista_aprobada` AFTER UPDATE ON `entrevistas` FOR EACH ROW BEGIN
    -- Si la entrevista fue aprobada
    IF NEW.resultado = 'aprobado' AND NEW.estatus = 'realizada' AND OLD.resultado != 'aprobado' THEN
        -- Para candidatos directos
        IF NEW.candidato_id IS NOT NULL THEN
            UPDATE candidatos SET estado = 'contratado' WHERE id = NEW.candidato_id;
            
            INSERT IGNORE INTO candidatos_activos 
            (candidato_id, nombre, correo, telefono, direccion, puesto, estado)
            SELECT 
                c.id, c.nombre, COALESCE(c.email, c.correo), c.telefono, c.direccion, c.puesto, 'activo'
            FROM candidatos c 
            WHERE c.id = NEW.candidato_id;
        END IF;
        
        -- Para usuarios
        IF NEW.usuario_id IS NOT NULL THEN
            INSERT IGNORE INTO candidatos_activos 
            (usuario_id, nombre, correo, telefono, direccion, puesto, estado)
            SELECT 
                u.id, u.nombre, u.correo, u.telefono, u.direccion, u.tipo_contrato, 'activo'
            FROM usuarios u 
            WHERE u.id = NEW.usuario_id;
        END IF;
    END IF;
    
    -- Si la entrevista fue rechazada
    IF NEW.resultado = 'rechazado' THEN
        IF NEW.candidato_id IS NOT NULL THEN
            UPDATE candidatos SET estado = 'rechazado' WHERE id = NEW.candidato_id;
        END IF;
        DELETE FROM candidatos_activos 
        WHERE usuario_id = NEW.usuario_id OR candidato_id = NEW.candidato_id;
    END IF;
END
$$
DELIMITER ;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `logs_sistema`
--

CREATE TABLE `logs_sistema` (
  `id` int(11) NOT NULL,
  `accion` text DEFAULT NULL,
  `usuario` varchar(100) DEFAULT NULL,
  `fecha` datetime DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `usuarios`
--

CREATE TABLE `usuarios` (
  `id` int(11) NOT NULL,
  `candidato_id` int(11) DEFAULT NULL,
  `nombre` varchar(100) NOT NULL,
  `correo` varchar(150) NOT NULL,
  `telefono` varchar(20) NOT NULL,
  `direccion` text DEFAULT NULL,
  `fecha_registro` datetime DEFAULT current_timestamp(),
  `tipo_contrato` enum('medio_tiempo','tiempo_completo') NOT NULL,
  `archivo_cv` varchar(255) DEFAULT NULL,
  `activo` tinyint(1) DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Volcado de datos para la tabla `usuarios`
--

INSERT INTO `usuarios` (`id`, `candidato_id`, `nombre`, `correo`, `telefono`, `direccion`, `fecha_registro`, `tipo_contrato`, `archivo_cv`, `activo`) VALUES
(7, NULL, 'Carlos Alejandro Cervantes Sanginez', 'carlitos@gmail.com', '5615311840', 'AV. SAN CARLOS', '2025-08-28 01:05:32', 'tiempo_completo', '7e97e28a3bd787fd1e683efaa269932b', 1);

-- --------------------------------------------------------

--
-- Estructura Stand-in para la vista `vista_candidatos_activos`
-- (Véase abajo para la vista actual)
--
CREATE TABLE `vista_candidatos_activos` (
`id` int(11)
,`usuario_id` int(11)
,`candidato_id` int(11)
,`nombre` varchar(100)
,`correo` varchar(150)
,`telefono` varchar(20)
,`puesto` varchar(100)
,`fecha_contratacion` timestamp
,`estado` enum('activo','inactivo','suspendido')
,`fecha_registro` datetime
,`total_entrevistas` bigint(21)
,`ultima_entrevista` date
);

-- --------------------------------------------------------

--
-- Estructura Stand-in para la vista `vista_entrevistas_completas`
-- (Véase abajo para la vista actual)
--
CREATE TABLE `vista_entrevistas_completas` (
`id` int(11)
,`fecha` date
,`hora` time
,`estatus` enum('pendiente','realizada','cancelada','reprogramada')
,`resultado` enum('aprobado','rechazado','sin_definir')
,`candidato_nombre` varchar(255)
,`candidato_email` varchar(255)
,`candidato_telefono` varchar(50)
,`puesto_deseado` varchar(100)
,`usuario_nombre` varchar(100)
,`tipo_contrato` varchar(100)
,`tipo_relacion` varchar(11)
,`notas` text
,`fecha_actualizacion` timestamp
);

-- --------------------------------------------------------

--
-- Estructura Stand-in para la vista `vista_entrevistas_pendientes`
-- (Véase abajo para la vista actual)
--
CREATE TABLE `vista_entrevistas_pendientes` (
`id` int(11)
,`fecha` date
,`hora` time
,`estatus` enum('pendiente','realizada','cancelada','reprogramada')
,`notas` text
,`candidato` varchar(255)
,`correo` varchar(255)
,`telefono` varchar(50)
,`puesto` varchar(100)
,`direccion` mediumtext
,`archivo_cv` varchar(255)
,`fecha_completa` varchar(21)
,`urgencia` varchar(7)
,`tipo_relacion` varchar(11)
);

-- --------------------------------------------------------

--
-- Estructura Stand-in para la vista `vista_estadisticas`
-- (Véase abajo para la vista actual)
--
CREATE TABLE `vista_estadisticas` (
`total_usuarios` bigint(21)
,`total_candidatos` bigint(21)
,`entrevistas_pendientes` bigint(21)
,`entrevistas_completadas` bigint(21)
,`candidatos_aprobados` bigint(21)
,`candidatos_activos` bigint(21)
,`tiempo_completo` bigint(21)
,`medio_tiempo` bigint(21)
,`entrevistas_hoy` bigint(21)
,`entrevistas_manana` bigint(21)
);

-- --------------------------------------------------------

--
-- Estructura para la vista `vista_candidatos_activos`
--
DROP TABLE IF EXISTS `vista_candidatos_activos`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `vista_candidatos_activos`  AS SELECT `ca`.`id` AS `id`, `ca`.`usuario_id` AS `usuario_id`, `ca`.`candidato_id` AS `candidato_id`, `ca`.`nombre` AS `nombre`, `ca`.`correo` AS `correo`, `ca`.`telefono` AS `telefono`, `ca`.`puesto` AS `puesto`, `ca`.`fecha_contratacion` AS `fecha_contratacion`, `ca`.`estado` AS `estado`, coalesce(`u`.`fecha_registro`,`c`.`fecha_registro`) AS `fecha_registro`, count(`e`.`id`) AS `total_entrevistas`, max(`e`.`fecha`) AS `ultima_entrevista` FROM (((`candidatos_activos` `ca` left join `usuarios` `u` on(`ca`.`usuario_id` = `u`.`id`)) left join `candidatos` `c` on(`ca`.`candidato_id` = `c`.`id`)) left join `entrevistas` `e` on(`ca`.`usuario_id` = `e`.`usuario_id` or `ca`.`candidato_id` = `e`.`candidato_id`)) WHERE `ca`.`estado` = 'activo' GROUP BY `ca`.`id`, `ca`.`usuario_id`, `ca`.`candidato_id`, `ca`.`nombre`, `ca`.`correo`, `ca`.`telefono`, `ca`.`puesto`, `ca`.`fecha_contratacion`, `ca`.`estado`, coalesce(`u`.`fecha_registro`,`c`.`fecha_registro`) ;

-- --------------------------------------------------------

--
-- Estructura para la vista `vista_entrevistas_completas`
--
DROP TABLE IF EXISTS `vista_entrevistas_completas`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `vista_entrevistas_completas`  AS SELECT `e`.`id` AS `id`, `e`.`fecha` AS `fecha`, `e`.`hora` AS `hora`, `e`.`estatus` AS `estatus`, `e`.`resultado` AS `resultado`, coalesce(`c`.`nombre`,`u`.`nombre`,`e`.`nombre`) AS `candidato_nombre`, coalesce(`c`.`email`,`c`.`correo`,`u`.`correo`,`e`.`correo`) AS `candidato_email`, coalesce(`c`.`telefono`,`u`.`telefono`,`e`.`telefono`) AS `candidato_telefono`, coalesce(`c`.`puesto`,`u`.`tipo_contrato`,`e`.`tipo_contrato`,'No especificado') AS `puesto_deseado`, `u`.`nombre` AS `usuario_nombre`, coalesce(`c`.`puesto`,`u`.`tipo_contrato`,`e`.`tipo_contrato`) AS `tipo_contrato`, CASE WHEN `e`.`candidato_id` is not null THEN 'Directo' WHEN `e`.`usuario_id` is not null THEN 'Via Usuario' ELSE 'Sin asignar' END AS `tipo_relacion`, `e`.`notas` AS `notas`, `e`.`fecha_actualizacion` AS `fecha_actualizacion` FROM ((`entrevistas` `e` left join `candidatos` `c` on(`e`.`candidato_id` = `c`.`id`)) left join `usuarios` `u` on(`e`.`usuario_id` = `u`.`id`)) ;

-- --------------------------------------------------------

--
-- Estructura para la vista `vista_entrevistas_pendientes`
--
DROP TABLE IF EXISTS `vista_entrevistas_pendientes`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `vista_entrevistas_pendientes`  AS SELECT `e`.`id` AS `id`, `e`.`fecha` AS `fecha`, `e`.`hora` AS `hora`, `e`.`estatus` AS `estatus`, `e`.`notas` AS `notas`, coalesce(`c`.`nombre`,`u`.`nombre`,`e`.`nombre`) AS `candidato`, coalesce(`c`.`email`,`c`.`correo`,`u`.`correo`,`e`.`correo`) AS `correo`, coalesce(`c`.`telefono`,`u`.`telefono`,`e`.`telefono`) AS `telefono`, coalesce(`c`.`puesto`,`u`.`tipo_contrato`,`e`.`tipo_contrato`) AS `puesto`, coalesce(`c`.`direccion`,`u`.`direccion`,`e`.`direccion`) AS `direccion`, coalesce(`c`.`archivo_cv`,`u`.`archivo_cv`,`e`.`archivo_cv`) AS `archivo_cv`, concat(`e`.`fecha`,' ',`e`.`hora`) AS `fecha_completa`, CASE WHEN concat(`e`.`fecha`,' ',`e`.`hora`) < current_timestamp() THEN 'Vencida' WHEN cast(`e`.`fecha` as date) = curdate() THEN 'Hoy' WHEN `e`.`fecha` = curdate() + interval 1 day THEN 'Mañana' ELSE 'Próxima' END AS `urgencia`, CASE WHEN `e`.`candidato_id` is not null THEN 'Directo' WHEN `e`.`usuario_id` is not null THEN 'Via Usuario' ELSE 'Sin asignar' END AS `tipo_relacion` FROM ((`entrevistas` `e` left join `candidatos` `c` on(`e`.`candidato_id` = `c`.`id`)) left join `usuarios` `u` on(`e`.`usuario_id` = `u`.`id`)) WHERE `e`.`estatus` = 'pendiente' ORDER BY `e`.`fecha` ASC, `e`.`hora` ASC ;

-- --------------------------------------------------------

--
-- Estructura para la vista `vista_estadisticas`
--
DROP TABLE IF EXISTS `vista_estadisticas`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `vista_estadisticas`  AS SELECT (select count(0) from `usuarios` where `usuarios`.`activo` = 1) AS `total_usuarios`, (select count(0) from `candidatos` where `candidatos`.`estado` = 'activo') AS `total_candidatos`, (select count(0) from `entrevistas` where `entrevistas`.`estatus` = 'pendiente') AS `entrevistas_pendientes`, (select count(0) from `entrevistas` where `entrevistas`.`estatus` = 'realizada') AS `entrevistas_completadas`, (select count(0) from `entrevistas` where `entrevistas`.`resultado` = 'aprobado') AS `candidatos_aprobados`, (select count(0) from `candidatos_activos` where `candidatos_activos`.`estado` = 'activo') AS `candidatos_activos`, (select count(0) from `usuarios` where `usuarios`.`tipo_contrato` = 'tiempo_completo' and `usuarios`.`activo` = 1) AS `tiempo_completo`, (select count(0) from `usuarios` where `usuarios`.`tipo_contrato` = 'medio_tiempo' and `usuarios`.`activo` = 1) AS `medio_tiempo`, (select count(0) from `entrevistas` where cast(`entrevistas`.`fecha` as date) = curdate()) AS `entrevistas_hoy`, (select count(0) from `entrevistas` where cast(`entrevistas`.`fecha` as date) = curdate() + interval 1 day) AS `entrevistas_manana` ;

--
-- Índices para tablas volcadas
--

--
-- Indices de la tabla `administradores`
--
ALTER TABLE `administradores`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `email` (`email`),
  ADD KEY `idx_email` (`email`),
  ADD KEY `idx_activo` (`activo`);

--
-- Indices de la tabla `candidatos`
--
ALTER TABLE `candidatos`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `email` (`email`),
  ADD KEY `idx_estado` (`estado`),
  ADD KEY `idx_fecha_registro` (`fecha_registro`),
  ADD KEY `idx_puesto` (`puesto`),
  ADD KEY `idx_creado_por` (`creado_por`);

--
-- Indices de la tabla `candidatos_activos`
--
ALTER TABLE `candidatos_activos`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_usuario_id` (`usuario_id`),
  ADD KEY `idx_candidato_id` (`candidato_id`),
  ADD KEY `idx_estado` (`estado`),
  ADD KEY `idx_fecha_contratacion` (`fecha_contratacion`);

--
-- Indices de la tabla `entrevistas`
--
ALTER TABLE `entrevistas`
  ADD PRIMARY KEY (`id`),
  ADD KEY `usuario_id` (`usuario_id`),
  ADD KEY `idx_candidato_id` (`candidato_id`),
  ADD KEY `idx_fecha` (`fecha`),
  ADD KEY `idx_estatus` (`estatus`),
  ADD KEY `idx_resultado` (`resultado`),
  ADD KEY `idx_fecha_hora` (`fecha`,`hora`),
  ADD KEY `idx_entrevistas_fecha_estatus` (`fecha`,`estatus`),
  ADD KEY `idx_entrevistas_usuario_resultado` (`usuario_id`,`resultado`);

--
-- Indices de la tabla `logs_sistema`
--
ALTER TABLE `logs_sistema`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_fecha` (`fecha`),
  ADD KEY `idx_usuario` (`usuario`);

--
-- Indices de la tabla `usuarios`
--
ALTER TABLE `usuarios`
  ADD PRIMARY KEY (`id`),
  ADD KEY `candidato_id` (`candidato_id`),
  ADD KEY `idx_fecha_registro` (`fecha_registro`),
  ADD KEY `idx_correo` (`correo`),
  ADD KEY `idx_tipo_contrato` (`tipo_contrato`),
  ADD KEY `idx_usuarios_tipo_fecha` (`tipo_contrato`,`fecha_registro`),
  ADD KEY `idx_activo` (`activo`);

--
-- AUTO_INCREMENT de las tablas volcadas
--

--
-- AUTO_INCREMENT de la tabla `administradores`
--
ALTER TABLE `administradores`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT de la tabla `candidatos`
--
ALTER TABLE `candidatos`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT de la tabla `candidatos_activos`
--
ALTER TABLE `candidatos_activos`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT de la tabla `entrevistas`
--
ALTER TABLE `entrevistas`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=15;

--
-- AUTO_INCREMENT de la tabla `logs_sistema`
--
ALTER TABLE `logs_sistema`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT de la tabla `usuarios`
--
ALTER TABLE `usuarios`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=8;

--
-- Restricciones para tablas volcadas
--

--
-- Filtros para la tabla `candidatos`
--
ALTER TABLE `candidatos`
  ADD CONSTRAINT `fk_candidatos_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `administradores` (`id`) ON DELETE SET NULL;

--
-- Filtros para la tabla `candidatos_activos`
--
ALTER TABLE `candidatos_activos`
  ADD CONSTRAINT `candidatos_activos_ibfk_1` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `candidatos_activos_ibfk_2` FOREIGN KEY (`candidato_id`) REFERENCES `candidatos` (`id`) ON DELETE CASCADE;

--
-- Filtros para la tabla `entrevistas`
--
ALTER TABLE `entrevistas`
  ADD CONSTRAINT `entrevistas_ibfk_1` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_entrevistas_candidatos` FOREIGN KEY (`candidato_id`) REFERENCES `candidatos` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Filtros para la tabla `usuarios`
--
ALTER TABLE `usuarios`
  ADD CONSTRAINT `usuarios_ibfk_1` FOREIGN KEY (`candidato_id`) REFERENCES `candidatos` (`id`) ON DELETE SET NULL;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
