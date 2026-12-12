/* Dixon MES — HVIR history check (12-12-2026). Changes NOTHING: the test update is rolled back.
   Shows that a change of the newest row reaches dbo.tbl_TestResult_Hist. */
USE DB_SafetyAnalyzer;
GO
BEGIN TRAN;
    UPDATE dbo.tbl_TestResult SET FinalResult = FinalResult WHERE TRId = (SELECT MAX(TRId) FROM dbo.tbl_TestResult);
    SELECT TOP 3 HistId, HistAt, Op, TRId, RowXml FROM dbo.tbl_TestResult_Hist ORDER BY HistId DESC;
ROLLBACK;
GO
/* after a real test on a tester: its newest copies */
SELECT TOP 10 HistId, HistAt, Op, TRId, RowXml FROM dbo.tbl_TestResult_Hist ORDER BY HistId DESC;
