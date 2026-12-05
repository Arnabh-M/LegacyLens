// Uniqueness on uid for every label (uid = "<Label>:<key>", always unique).
CREATE CONSTRAINT system_uid IF NOT EXISTS FOR (n:System) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT domain_uid IF NOT EXISTS FOR (n:Domain) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT module_uid IF NOT EXISTS FOR (n:Module) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT program_uid IF NOT EXISTS FOR (n:Program) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT paragraph_uid IF NOT EXISTS FOR (n:Paragraph) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT copybook_uid IF NOT EXISTS FOR (n:Copybook) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT field_uid IF NOT EXISTS FOR (n:Field) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT table_uid IF NOT EXISTS FOR (n:Table) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT column_uid IF NOT EXISTS FOR (n:Column) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT rule_uid IF NOT EXISTS FOR (n:BusinessRule) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT job_uid IF NOT EXISTS FOR (n:Job) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT transaction_uid IF NOT EXISTS FOR (n:Transaction) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT unknown_uid IF NOT EXISTS FOR (n:Unknown) REQUIRE n.uid IS UNIQUE;

// Uniqueness on name where names are globally unique (Paragraph/Column names repeat;
// BusinessRule's name is its id).
CREATE CONSTRAINT domain_name IF NOT EXISTS FOR (n:Domain) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT module_name IF NOT EXISTS FOR (n:Module) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT program_name IF NOT EXISTS FOR (n:Program) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT copybook_name IF NOT EXISTS FOR (n:Copybook) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT field_name IF NOT EXISTS FOR (n:Field) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT table_name IF NOT EXISTS FOR (n:Table) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT rule_name IF NOT EXISTS FOR (n:BusinessRule) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT job_name IF NOT EXISTS FOR (n:Job) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT transaction_name IF NOT EXISTS FOR (n:Transaction) REQUIRE n.name IS UNIQUE;

// Full-text search across entity names and rule text (powers /api/search).
CREATE FULLTEXT INDEX entityNames IF NOT EXISTS
FOR (n:Program|Field|Table|Column|Copybook|BusinessRule|Module|Domain|Job|Transaction)
ON EACH [n.name, n.text];

// Range indexes for ranking and grouping.
CREATE INDEX program_risk IF NOT EXISTS FOR (n:Program) ON (n.riskScore);
CREATE INDEX module_community IF NOT EXISTS FOR (n:Module) ON (n.communityId);
CREATE INDEX column_name IF NOT EXISTS FOR (n:Column) ON (n.name);
CREATE INDEX paragraph_name IF NOT EXISTS FOR (n:Paragraph) ON (n.name);
