/* Dixon MES — take the HVIR history trigger away (12-12-2026). The tester then works exactly as before.
   The history table and its rows are kept (drop it yourself if not wanted: DROP TABLE dbo.tbl_TestResult_Hist). */
USE DB_SafetyAnalyzer;
GO
IF OBJECT_ID(N'dbo.trg_TestResult_Hist') IS NOT NULL DROP TRIGGER dbo.trg_TestResult_Hist;
GO
SELECT 'trigger removed' AS result;
