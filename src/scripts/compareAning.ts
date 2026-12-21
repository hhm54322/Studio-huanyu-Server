import { writeFileSync } from 'node:fs'
import { config } from '../config.js'
import { generateAningBudget } from '../report/aning.js'
import { generateReport } from '../report/generator.js'
import { reportSubmissionSchema } from '../validators/reportSubmission.js'
const sample = reportSubmissionSchema.parse({
  locale: 'zh',
  basicInfo: {
    fullName: 'QA',
    gender: 'female',
    email: 'comparison@example.com',
    visitPurpose: 'nasopharyngeal_cancer',
    chiefComplaint: '刚确诊鼻咽癌，未提供病理和分期资料，希望了解来华治疗。',
  },
  selectedRegions: ['north_america', 'southeast_asia', 'japan_korea'],
})
if (!process.argv[2]) throw Error('Provide a new output file path')
const start = Date.now()
const report = process.argv.includes('--budget')
  ? {
      generatedBy: 'budget',
      aning: { budget: await generateAningBudget(sample, '鼻咽癌') },
    }
  : await generateReport(sample, 'QA-NPC-01')
console.log(
  config.medicalLlmModel,
  Date.now() - start,
  report.generatedBy,
  Boolean(report.aning),
)
if (!report.aning) throw Error('Template fallback')
writeFileSync(process.argv[2], JSON.stringify(report, null, 2), {
  mode: 0o600,
  flag: 'wx',
})
