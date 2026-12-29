import { patientCopy, patientLanguage } from './patientContext.js'
import type { GeneratedReport } from './types.js'

// Service scope belongs to the product. The clinical writer explains when each
// form of support would help this person in guide.serviceIntro. Neither a
// historical report nor the writer can create prices or change entitlements.
export function reportServices(locale: string): GeneratedReport['packages'] {
  const tx=patientCopy(patientLanguage(locale)?locale:'en')
  const option=(name:string, icon:string, features:string[], excluded?:string) => {
    const items: NonNullable<GeneratedReport['packages'][number]['featureDetails']> =
      features.map(label => ({label, status:'included'}))
    if (excluded) items.push({label:excluded,status:'excluded'})
    return {name, price:'', icon, highlight:icon==='Video',
      features:items.map(item=>item.label), featureDetails:items}
  }
  return [
    option(tx('专业报告 · 书面评估','Professional report · Written review','Relatório profissional · Avaliação por escrito',
      'Laporan profesional · Penilaian tertulis','Laporan profesional · Penilaian bertulis'), 'FileText', [
      tx('梳理已有病历和检查结果','Review of existing records and results','Análise de laudos e resultados disponíveis',
        'Tinjauan rekam medis dan hasil pemeriksaan yang ada','Semakan rekod dan keputusan ujian yang ada'),
      tx('可考虑的就医方案与下一步','Care options and next steps','Opções de atendimento e próximos passos',
        'Pilihan perawatan dan langkah selanjutnya','Pilihan rawatan dan langkah seterusnya'),
      tx('分项费用和可能的额外支出','Itemised costs and possible extras','Custos detalhados e possíveis despesas extras',
        'Rincian biaya dan kemungkinan biaya tambahan','Pecahan kos dan kemungkinan caj tambahan'),
      tx('匹配医院与专科方向','Hospital and specialty suggestions','Sugestões de hospitais e especialidades',
        'Saran rumah sakit dan spesialisasi','Cadangan hospital dan bidang kepakaran'),
      tx('可下载的评估报告','Downloadable report','Relatório disponível para download',
        'Laporan yang dapat diunduh','Laporan yang boleh dimuat turun'),
    ],tx('不含视频面诊','Video consultation not included','Não inclui videoconsulta','Tidak termasuk konsultasi video','Tidak termasuk konsultasi video')),
    option(tx('标准面诊包','Video consultation','Consulta por vídeo','Konsultasi video','Konsultasi video'),'Video', [
      tx('整理想当面问医生的问题','Prepare questions for the doctor','Prepare as perguntas para o médico',
        'Susun pertanyaan untuk dokter','Sediakan soalan untuk doktor'),
      tx('视频讨论检查结果和治疗选择','Discuss findings and options by video','Converse sobre os resultados e as opções por vídeo',
        'Diskusikan hasil pemeriksaan dan pilihan perawatan melalui video','Bincangkan keputusan dan pilihan rawatan melalui video'),
      tx('问清方案的利弊和后续安排','Ask about benefits, risks and follow-up','Esclareça os benefícios, riscos e o acompanhamento',
        'Tanyakan manfaat, risiko, dan tindak lanjut','Tanya tentang manfaat, risiko dan susulan'),
      tx('预约时确认医生、语言和时长','Confirm the doctor, language and duration when booking','Confirme o médico, o idioma e a duração ao agendar',
        'Pastikan dokter, bahasa, dan durasi saat membuat janji','Sahkan doktor, bahasa dan tempoh semasa membuat janji temu'),
    ]),
    option(tx('深度面诊包 · 多学科会诊','Multidisciplinary consultation','Consulta multidisciplinar',
      'Konsultasi multidisiplin','Konsultasi pelbagai disiplin'),'MessageSquare', [
      tx('梳理不同医生的建议和分歧','Review where medical opinions differ','Identifique as diferenças entre as recomendações',
        'Tinjau perbedaan saran dari beberapa dokter','Semak perbezaan pendapat antara doktor'),
      tx('讨论不同方案的适用条件','Discuss which options fit your circumstances','Discuta quais opções se aplicam ao seu caso',
        'Diskusikan pilihan yang sesuai dengan kondisi Anda','Bincangkan pilihan yang sesuai dengan keadaan anda'),
      tx('讨论先后顺序和后续复诊','Clarify the sequence of care and follow-up','Esclareça a ordem das etapas e o acompanhamento',
        'Perjelas urutan perawatan dan tindak lanjut','Perjelas urutan rawatan dan susulan'),
      tx('预约前确认参与科室和会诊形式','Confirm participating specialties and format before booking',
        'Confirme as especialidades e o formato antes de agendar','Pastikan spesialisasi dan bentuk konsultasi sebelum membuat janji',
        'Sahkan bidang kepakaran dan cara konsultasi sebelum membuat janji temu'),
    ]),
  ]
}
