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

module.exports = { createRecord, adminSummary, studentProjection };
