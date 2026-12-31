'use strict';

const { publicAssessment } = require('./_html-assessment');

function createRecord({ id, classId, className, parsed, sourceHash, createdAt, createdBy }) {
  if (!id || !classId || !parsed?.config || !sourceHash) throw new Error('Data asesmen tidak lengkap.');
  return {
    id,
    classId,
    className: className || '',
    status: 'draft',
    source: parsed.source,
    sourceHash,
    reviewStatus: 'teacher_confirmed',
    contentType: parsed.config.content_type,
    subject: parsed.config.subject,
    grade: parsed.config.grade,
    title: parsed.config.title,
    questionCount: Array.isArray(parsed.config.questions) ? parsed.config.questions.length : 0,
    stimulusCount: Array.isArray(parsed.config.stimuli) ? parsed.config.stimuli.length : 0,
    config: parsed.config,
    createdAt,
    updatedAt: createdAt,
    createdBy,
  };
}

function adminSummary(record) {
  if (!record || typeof record !== 'object') return null;
  return {
    id: record.id,
    classId: record.classId,
    className: record.className || '',
    status: record.status,
    source: record.source,
    reviewStatus: record.reviewStatus,
    contentType: record.contentType,
    subject: record.subject,
    grade: record.grade,
    title: record.title,
    questionCount: record.questionCount,
    stimulusCount: record.stimulusCount,
    ...(record.config?.program ? { programKind: record.config.program.kind, programId: record.config.program.id } : {}),
    durationMinutes: record.config?.duration_minutes || null,
    minimumAccessMinutes: Number(record.minimumAccessMinutes) || 0,
    prerequisiteMaterialIds: Array.isArray(record.prerequisiteMaterialIds) ? record.prerequisiteMaterialIds : [],
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function studentProjection(record) {
  if (!record || record.status !== 'published') return null;
  const assessment = publicAssessment(record.config);
  if (!assessment) return null;
  return {
    id: record.id,
    classId: record.classId,
    status: record.status,
    assessment,
  };
}

function practiceReview(record) {
  if (record?.contentType !== 'PRACTICE') return null;
  const assessment = studentProjection(record)?.assessment;
  if (!assessment) return null;
  // This explicit review is authorized separately after submission.
  assessment.questions.forEach((question, index) => {
    const original = record.config.questions[index];
    if (record.config.schema_version === '1.2' && original.explanation) question.explanation = original.explanation;
    if (question.type === 'CATEGORY') {
      question.statements.forEach((statement, row) => { statement.answer = original.statements[row].answer; });
    } else question.answer = original.answer;
  });
  return assessment;
}

module.exports = { createRecord, adminSummary, studentProjection, practiceReview };
