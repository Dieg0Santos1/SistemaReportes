-- Ejecutar en YCHIDB3 con una cuenta administradora. Solo permite SELECT.
GRANT SELECT ON OBJECT::dbo.tbCopiasOV2 TO gre_app_test;
GRANT SELECT ON OBJECT::dbo.tbDestino TO gre_app_test;
GRANT SELECT ON OBJECT::dbo.tbPapel TO gre_app_test;
GRANT SELECT ON OBJECT::dbo.tbColores TO gre_app_test;
GRANT SELECT ON OBJECT::dbo.tbObFact TO gre_app_test;
