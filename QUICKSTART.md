# Quick Start Guide

This guide summarises the minimal steps required to reproduce the analysis.

## Step 1: Install Dependencies

```bash
pip install -r requirements.txt
cp scripts/config.example.py scripts/config.py
```

Recommended: Python 3.11+

Optional (for notebooks/visuals):
```bash
pip install -r requirements-notebooks.txt
```

## Step 2: Run the Pipeline
The example config uses DuckDB, so there is no database server to set up.

```bash
python scripts/run_pipeline.py
```

For a faster demo run:
```bash
python scripts/run_pipeline.py --fast
```
Fast mode covers 2021 to 2025 and skips pit stops.

This will:
- Download F1 data from the Ergast API
- Clean and transform the data
- Load the processed data into your database

The project covers 2015 to the current season. Years outside that range are clamped.

## Step 3: Run Your First Query

```bash
# See what queries are available
python scripts/run_queries.py --list

# Run a query
python scripts/run_queries.py --query key_performance_indicators

# Export results
python scripts/run_queries.py --query key_performance_indicators --export
```

## Summary

You now have a complete F1 Red Bull analytics database running locally.

### Next Steps
- Explore queries in `database/queries/analytical_queries.sql`
- Connect Power BI to the database: see `powerbi/README.md`
- Run custom queries: `duckdb f1_analytics.duckdb`, or `sqlite3 f1_analytics.db` if you chose SQLite

### Optional Flags
- Incremental load: `python scripts/run_pipeline.py --incremental`
- Skip data quality checks: `python scripts/run_pipeline.py --skip-quality`
- Relax schema enforcement: `python scripts/run_pipeline.py --no-strict-schema`

### Need Help?
- Consult the full [README.md](README.md) for detailed documentation.
- For connection issues, confirm that your database service is running and `config.py` contains valid credentials.
