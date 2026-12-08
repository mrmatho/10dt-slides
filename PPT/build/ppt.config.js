// Repo-specific settings for the PowerPoint export (the code in lib/ is shared between slide repos).
module.exports = {
  course: 'Year 10 Digital Technologies',
  decks: [
    {
      file: '1 - The Terminal.pptx',
      title: 'The Terminal',
      pages: ['01_terminal', '02_terminal_wildcards_piping', '03_terminal_tools', '04_terminal_scripting', '05_terminal_advanced_scripting', '06_terminal_process_management'],
      gradient: ['1E3A5F', '0F766E'],
    },
    {
      file: '2 - Cybersecurity.pptx',
      title: 'Cybersecurity',
      pages: ['07_cybersecurity_intro', '08_authentication', '09_cryptography_in_cybersecurity', '10_phishing_and_social', '11_emerging_issues_in_cybersecurity', '12_network_security', '13_applying_cryptography', '14_viruses_and_malware', '15_risk_mitigation_strategies'],
      gradient: ['7F1D1D', '1E3A5F'],
    },
    {
      file: '3 - Emerging Technologies.pptx',
      title: 'Emerging Technologies',
      pages: ['16_emerging_technologies', '17_idea_generation', '18_feasibility_analysis', '19_planning_a_project', '20_designing_an_emerging_solution', '21_creating_a_pitch', '22_evaluating_the_pitch'],
      gradient: ['4C1D95', '0E7490'],
    },
    {
      file: '4 - Web Apps.pptx',
      title: 'Web Apps',
      pages: ['23_dynamic_web_apps', '24_HTTP_requests_and_responses', '25_flask_templates', '26_flask_forms', '27_storing_user_input', '28_crud_web_apps', '29_planning_a_web_app', '30_designing_a_web_app', '31_data_persistence', '32_adding_and_modifying_records', '33_testing_a_web_app', '34_evaluating_a_web_app'],
      gradient: ['14532D', '1E3A5F'],
    },
    {
      file: '5 - Exam Revision.pptx',
      title: 'Exam Revision',
      pages: ['35_exam_revision'],
      gradient: ['1E3A5F', '9A3412'],
    },
  ],
  // PowerPoint section names (one section per lesson file)
  sectionNames: {
    '01_terminal': '1. Navigating and Managing Files',
    '02_terminal_wildcards_piping': '2. Wildcards, Redirection and Piping',
    '03_terminal_tools': '3. Tools Worth Knowing',
    '04_terminal_scripting': '4. Simple Scripting',
    '05_terminal_advanced_scripting': '5. Levelling Up Scripts',
    '06_terminal_process_management': '6. Process Management',
    '07_cybersecurity_intro': '7. Cybersecurity Introduction',
    '08_authentication': '8. Authentication',
    '09_cryptography_in_cybersecurity': '9. Cryptography in Cybersecurity',
    '10_phishing_and_social': '10. Phishing and Social Engineering',
    '11_emerging_issues_in_cybersecurity': '11. Emerging Issues in Cybersecurity',
    '12_network_security': '12. Networks and Network Security',
    '13_applying_cryptography': '13. Applying Cryptography',
    '14_viruses_and_malware': '14. Viruses and Malware',
    '15_risk_mitigation_strategies': '15. Risk Mitigation Strategies',
    '16_emerging_technologies': '16. Emerging Technologies',
    '17_idea_generation': '17. Idea Generation',
    '18_feasibility_analysis': '18. Feasibility',
    '19_planning_a_project': '19. Planning a Project',
    '20_designing_an_emerging_solution': '20. Designing an Emerging Solution',
    '21_creating_a_pitch': '21. Creating a Pitch',
    '22_evaluating_the_pitch': '22. Evaluating the Pitch',
    '23_dynamic_web_apps': '23. Dynamic Web Apps',
    '24_HTTP_requests_and_responses': '24. HTTP Requests and Responses',
    '25_flask_templates': '25. Flask Templates',
    '26_flask_forms': '26. Forms in Flask',
    '27_storing_user_input': '27. Storing User Input',
    '28_crud_web_apps': '28. CRUD Web Apps',
    '29_planning_a_web_app': '29. Planning a Web App',
    '30_designing_a_web_app': '30. Designing a Web App',
    '31_data_persistence': '31. Data Persistence',
    '32_adding_and_modifying_records': '32. Adding and Modifying Records',
    '33_testing_a_web_app': '33. Testing a Web App',
    '34_evaluating_a_web_app': '34. Evaluating a Web App',
    '35_exam_revision': '35. Exam Revision',
  },
  // Overrides of the default style profile in lib/render.js, taken from styles.css and uno.config.ts
  style: {
    text: '1F2937', // text-secondary (gray-800)
    heading: { color: '1E3A5F', semibold: true }, // text-brand (navy), weight 600
    h1Sub: false, // `.slidev-layout h1 + p { opacity: 1 }`
    h3px: 19.2, // h3 { font-size: 1.2rem }
    listGap: 10, // li { margin-bottom: 10px }
    subListGap: 5,
    bullets: { chars: ['2192'], color: '64748B' }, // → arrows in accent-light
    strong: { bg: 'FEF08A', underline: null, scale: 1.1 }, // yellow-200, 1.1rem
    em: { bg: null },
    emStrong: { bg: 'FEF08A' },
    note: { bg: 'D8E6FD', color: '1E40AF', font: 'sans', scale: 1.25, bar: '3B82F6', radius: 0 },
    quote: { bg: 'DBEAFE', color: '1F2937', font: 'sans', scale: 1.15, bar: '1B4589', radius: 0 },
    columns: { left: null, right: null, pad: 8, radius: 0 }, // plain columns
    table: { thBg: '777777', thColor: 'FFFFFF', thBorder: 'CCCCCC', cellBorder: 'CCCCCC' },
    footer: null, // no global-bottom.vue footer in this repo
    lineNumbers: true,
  },
  mermaid: { layout: 'elk', look: 'classic' }, // from setup/mermaid.ts
}
