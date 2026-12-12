/* Dixon MES — HVIR tester: keep EVERY test (12-12-2026)
   The tester writes each new test of a code over the last one. This adds, in the tester's own database
   (192.168.2.97 · DB_SafetyAnalyzer), a history table and a trigger: whenever the tester inserts or changes a row,
   a copy of the new row (as XML) goes into dbo.tbl_TestResult_Hist, with the SQL Server's own time (HistAt).
   The tester's table itself is not changed. Dixon MES reads dbo.tbl_TestResult_Hist every 10 s (SELECT only).
   Run ONCE in SSMS on DB_SafetyAnalyzer. To take it away: hvir_history_remove.sql.
   AFTER RUNNING: do one test on EACH tester and check it was saved (hvir_history_test.sql). If a tester shows a save
   error, run hvir_history_remove.sql at once (some programs cannot save into a table that has a trigger). */
USE DB_SafetyAnalyzer;
GO
IF OBJECT_ID(N'dbo.tbl_TestResult_Hist') IS NULL
    CREATE TABLE dbo.tbl_TestResult_Hist (
        HistId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_TestResult_Hist PRIMARY KEY,
        HistAt datetime2(3) NOT NULL CONSTRAINT DF_TestResult_Hist_At DEFAULT SYSDATETIME(),
        Op char(1) NOT NULL,
        TRId bigint NULL,
        RowXml xml NULL);
GO
IF OBJECT_ID(N'dbo.trg_TestResult_Hist') IS NOT NULL DROP TRIGGER dbo.trg_TestResult_Hist;
GO
CREATE TRIGGER dbo.trg_TestResult_Hist ON dbo.tbl_TestResult AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT OFF;   -- a failed copy must never stop the tester's own save
    BEGIN TRY
        INSERT INTO dbo.tbl_TestResult_Hist (Op, TRId, RowXml)
        SELECT CASE WHEN EXISTS (SELECT 1 FROM deleted) THEN 'U' ELSE 'I' END, i.TRId,
               (SELECT x.* FROM inserted x WHERE x.TRId = i.TRId FOR XML RAW('r'), TYPE)
        FROM inserted i;
    END TRY
    BEGIN CATCH
        -- skipped: the tester's test is saved as always
    END CATCH
END
GO
SELECT 'installed' AS result, (SELECT COUNT(*) FROM dbo.tbl_TestResult_Hist) AS history_rows;
