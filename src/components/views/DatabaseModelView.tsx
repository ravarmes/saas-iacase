import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Database, HelpCircle, Link2Off } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import { exportDatabaseModelToPNG } from '../../services/exportService';
import { checkDatabase, guaranteesOf, type CheckKind, type DatabaseCheck, type TableGuarantees } from '../../utils/databaseModel';
import { databaseDrawing } from '../../utils/mermaid/databaseText';
import { ContextFilter } from '../common/ContextFilter';
import { MermaidCanvas } from '../common/MermaidCanvas';
import { cardIntro, cardTitle } from './cardStyles';

const NO_TABLES = { tables: [] };

const GROUPS: { kind: CheckKind; title: string; hint: string; color: string; icon: React.ReactNode }[] = [
  {
    kind: 'mismatch',
    title: 'Não bate',
    hint: 'Um dos dois lados está errado. A classe se corrige no Diagrama de Classes UML; a tabela, pela IA: "Corrija na atividade 10: ...".',
    color: 'var(--accent-danger)',
    icon: <AlertTriangle size={16} />
  },
  { kind: 'look', title: 'Confira', hint: 'Pode estar certo. Só quem conhece o sistema sabe.', color: 'var(--accent-warning)', icon: <HelpCircle size={16} /> },
  {
    kind: 'foreignKey',
    title: 'Chave estrangeira, dentro do mesmo contexto',
    hint: 'A linha do diagrama virou uma coluna com REFERENCES. O banco não aceita um valor que não existe na outra tabela.',
    color: 'var(--accent-success)',
    icon: <Check size={16} />
  },
  {
    kind: 'plainId',
    title: 'Id de outro contexto, sem chave estrangeira',
    hint: 'A coluna só guarda o valor. Um contexto não prende o banco do outro, e quem confere se o registro existe é o código, perguntando ao outro módulo.',
    color: 'var(--accent-primary)',
    icon: <Link2Off size={16} />
  }
];

const Checks: React.FC<{ checks: DatabaseCheck[] }> = ({ checks }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
    {GROUPS.map(({ kind, title, hint, color, icon }) => {
      const found = checks.filter(check => check.kind === kind);
      if (found.length === 0) return null;
      return (
        <div key={kind}>
          <h4 style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.925rem', fontWeight: 700, color }}>
            {icon}
            <span>{title} ({found.length})</span>
          </h4>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.15rem 0 0.4rem' }}>{hint}</p>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                  <th style={{ padding: '0.35rem 0.6rem', width: '42%' }}>No diagrama de classes</th>
                  <th style={{ padding: '0.35rem 0.6rem' }}>No banco</th>
                </tr>
              </thead>
              <tbody>
                {found.map(({ diagram, database }) => (
                  <tr key={`${diagram}|${database}`} style={{ borderTop: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '0.4rem 0.6rem' }}>{diagram}</td>
                    <td style={{ padding: '0.4rem 0.6rem' }}>{database}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    })}
  </div>
);

const code: React.CSSProperties = { fontFamily: 'var(--font-mono)', fontSize: '0.8rem' };
const cell: React.CSSProperties = { padding: '0.5rem 0.6rem', verticalAlign: 'top' };

const Guarantees: React.FC<{ tables: TableGuarantees[] }> = ({ tables }) => (
  <div style={{ overflowX: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
      <thead>
        <tr style={{ textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
          <th style={{ ...cell, width: '20%' }}>Tabela</th>
          <th style={{ ...cell, width: '24%' }}>Colunas que podem ficar vazias</th>
          <th style={cell}>O que o banco exige de cada linha</th>
        </tr>
      </thead>
      <tbody>
        {tables.map(({ table, context, nullable, rules, initialRows }) => (
          <tr key={`${context}.${table}`} style={{ borderTop: '1px solid var(--border-color)' }}>
            <td style={cell}>
              <strong>{table}</strong>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{context}</div>
              {initialRows > 0 && <div style={{ fontSize: '0.75rem', color: 'var(--accent-success)' }}>já nasce com {initialRows === 1 ? '1 linha' : `${initialRows} linhas`}</div>}
            </td>
            <td style={{ ...cell, ...code }}>{nullable.length > 0 ? nullable.map(name => <div key={name}>{name}</div>) : <span style={{ color: 'var(--text-muted)' }}>nenhuma</span>}</td>
            <td style={cell}>
              {rules.length > 0 ? (
                rules.map(({ name, text }) => (
                  <div key={`${name}|${text}`} style={{ marginBottom: '0.3rem' }}>
                    {name && <strong style={{ fontSize: '0.8rem' }}>{name}: </strong>}
                    <span style={code}>{text}</span>
                  </div>
                ))
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>nada além da chave</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const DatabaseModelView: React.FC = () => {
  const { activeProject } = useProject();
  const [chosenSchema, setChosenSchema] = useState('');
  const model = activeProject?.databaseModel ?? NO_TABLES;
  const domainModel = activeProject?.domainModel;
  const contexts = [...new Set(model.tables.map(({ schema, context }) => context ?? schema))];
  const shownContext = contexts.length > 1 && contexts.includes(chosenSchema) ? chosenSchema : '';
  const drawing = useMemo(
    () => databaseDrawing(shownContext ? { tables: model.tables.filter(({ schema, context }) => (context ?? schema) === shownContext) } : model, domainModel),
    [model, domainModel, shownContext]
  );
  if (!activeProject) return null;

  const tableCount = model.tables.length;
  const checks = checkDatabase(activeProject);
  const guarantees = guaranteesOf(model.tables)?.filter(({ context }) => !shownContext || context === shownContext);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', paddingBottom: '2rem' }}>
      <div className="glass-panel" style={{ padding: '1.25rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div style={{ background: 'rgba(99, 102, 241, 0.15)', padding: '0.5rem', borderRadius: 'var(--radius-sm)', color: 'var(--accent-primary)' }}>
          <Database size={22} />
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Modelo do Banco</h2>
            <span className="badge badge-purple" style={{ fontSize: '0.75rem' }}>{activeProject.acronym}</span>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
            As tabelas que a IA escreveu nas migrations do repositório. Aqui não se desenha: o que mudar lá aparece aqui.
          </p>
        </div>
      </div>

      <div className="card">
        <h3 style={cardTitle}>Tabelas de cada contexto</h3>
        <p style={cardIntro}>
          Linha cheia: chave estrangeira, sempre dentro do mesmo contexto. Linha tracejada: a coluna guarda o id de um registro de outro contexto, sem chave estrangeira.
          A coluna com <em>nulo</em> pode ficar vazia.
        </p>
        <MermaidCanvas
          drawing={drawing}
          label="Modelo do banco"
          onExport={() => exportDatabaseModelToPNG(activeProject)}
          empty={
            <>
              <strong>Ainda não há tabelas.</strong>
              <br />
              Com o diagrama de classes pronto, peça no chat do agente: <strong>Elabore a atividade 10</strong>. As tabelas aparecem aqui assim que a IA as escrever.
            </>
          }
        >
          <ContextFilter contexts={contexts} value={shownContext} onChange={setChosenSchema} />
        </MermaidCanvas>
      </div>

      {tableCount > 0 && (
        <div className="card">
          <h3 style={cardTitle}>O banco bate com o diagrama de classes?</h3>
          <p style={cardIntro}>
            Cada linha entre classes do mesmo contexto vira uma chave estrangeira. Cada id de outro contexto vira uma coluna comum. Cada atributo tem a sua coluna.
          </p>
          <Checks checks={checks} />
        </div>
      )}

      {tableCount > 0 && (
        <div className="card">
          <h3 style={cardTitle}>O que cada tabela garante</h3>
          <p style={cardIntro}>Vale para qualquer programa que grave no banco. O que não está aqui, quem garante é o código.</p>
          {guarantees ? <Guarantees tables={guarantees} /> : <p style={{ fontSize: '0.85rem' }}>As tabelas deste projeto foram lidas antes desta lista existir. Peça à IA: <strong>Rode npm run banco</strong>.</p>}
        </div>
      )}
    </div>
  );
};
