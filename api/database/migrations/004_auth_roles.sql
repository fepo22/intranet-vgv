UPDATE apptms_admins
SET role = 'Administrativo'
WHERE role IS NULL
   OR role NOT IN ('Administrador','Gerencia','Comercial','Abastecimiento','Logística','Facturación','Conductor','Administrativo');
