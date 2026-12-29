// ABCare OmniFlow: static FAQ content
// Works offline, without the AI and without internet.
// Edit this file to update FAQ content for the clinic.

export interface FaqItem {
  q: string;
  a: string;
}

export interface FaqCategory {
  category: string;
  items: FaqItem[];
}

export const FAQ_DATA: FaqCategory[] = [
  {
    category: 'Queue',
    items: [
      {
        q: 'How do I add a patient to today\'s queue?',
        a: 'Open the Queue page. For a booked patient, click Arrived beside the name under Today\'s appointments. For a walk-in patient, search the name or phone number under Walk-in patient and click Add. Only staff can add patients here.',
      },
      {
        q: 'How do I add a new patient who isn\'t in the system yet?',
        a: 'On the Queue page, click New patient. Fill in the details and save. The patient is added to the queue automatically.',
      },
      {
        q: 'What does the "In consult" status mean?',
        a: 'The doctor clicked Call next patient and is seeing this patient now. Only the doctor can mark the patient as Done.',
      },
      {
        q: 'Can I change the order of patients in the queue?',
        a: 'Yes, if you are staff. Drag a row to its new place, or open the menu of the row and choose Move up or Move down. The new order is saved at once.',
      },
      {
        q: 'I added the wrong patient to the queue. What do I do?',
        a: 'Open the menu of the row and choose Remove from queue. If the doctor already called the patient, choose Back to waiting first.',
      },
      {
        q: 'What is "Close the day"?',
        a: 'It clears the queue at the end of the clinic day. Staff find it in the menu at the top of the Queue page. The visits are kept for the dashboard.',
      },
    ],
  },
  {
    category: 'Appointments',
    items: [
      {
        q: 'Can I book an appointment on a Sunday?',
        a: 'No. The clinic is closed on Sundays, so those days cannot be selected. The doctor can also block other dates under Schedule on the Appointments page.',
      },
      {
        q: 'What happens to missed appointments?',
        a: 'The system checks every 30 minutes. An appointment that is more than 30 minutes past its time and was not marked as attended becomes a No-show. This does not happen while the patient is in the queue. If the patient comes late on the same day, you can still click Arrived.',
      },
      {
        q: 'How do I mark a patient as attended?',
        a: 'Click Arrived beside the name, on the Queue page or the Appointments page. The patient is also added to the queue. For an earlier day, open the day on the Appointments page and click Mark attended.',
      },
      {
        q: 'Can appointments repeat automatically?',
        a: 'Yes. When booking, set Repeat to Weekly, Monthly or Yearly. Every visit is added to the calendar until the end date, or for one year without one. Sundays, blocked days and full times are skipped and listed after booking.',
      },
      {
        q: 'How do I move an appointment to another day or time?',
        a: 'On the Appointments page, select the day. Open the menu of the appointment, choose Reschedule, pick the new date and time and click Save new time. A missed appointment becomes confirmed again. For a repeating appointment, only that visit moves. The patient gets no message about the change, so tell them the new time.',
      },
      {
        q: 'How do I cancel an appointment?',
        a: 'On the Appointments page, select the day. Open the menu of the appointment, choose Cancel appointment and confirm.',
      },
    ],
  },
  {
    category: 'Patient records',
    items: [
      {
        q: 'What is the difference between Archive and Delete?',
        a: 'Archive hides the patient from the patient list and keeps all records. The Super Admin can restore the patient. Only the Super Admin can delete a record permanently, and that cannot be undone.',
      },
      {
        q: 'What does the Verified mark mean?',
        a: 'The doctor confirmed that the information of this patient is accurate and complete. Staff can add patients, but only the doctor can verify them.',
      },
      {
        q: 'How do I upload a patient photo?',
        a: 'Open the record of the patient, choose Edit on the Overview tab and click Upload photo. Use a JPEG, PNG or WebP image of up to 10 MB.',
      },
      {
        q: 'Can I search for a patient?',
        a: 'Yes. Click the search box at the top of any page or press Ctrl + K. You can search by name or phone number.',
      },
      {
        q: 'What information is in the History tab?',
        a: 'Past medical conditions, maintenance medications, travel history, family history, and personal and social history. Consultations have their own tab.',
      },
    ],
  },
  {
    category: 'Consultations',
    items: [
      {
        q: 'How do I add a consultation?',
        a: 'Open the record of the patient and click Start consultation, fill in the form and save. Only staff can add consultations.',
      },
      {
        q: 'What does "Reviewed" mean?',
        a: 'The consultation was marked as checked by the doctor or staff, and the date is saved with it. Consultations that are not marked yet show as pending.',
      },
      {
        q: 'What are doctor notes?',
        a: 'Notes that only the doctor can see and edit. Use them for clinical impressions or instructions.',
      },
      {
        q: 'What vitals can I record?',
        a: 'Blood Pressure (systolic/diastolic), Heart Rate (bpm), Temperature (°C), SpO2 (%), Weight (kg), and Height (cm).',
      },
    ],
  },
  {
    category: 'Accounts and sign in',
    items: [
      {
        q: 'I can\'t sign in. It says my account is locked.',
        a: 'After 5 failed attempts the account is locked for 15 minutes. Wait and try again. If you forgot your password, use Forgot password? on the sign in screen.',
      },
      {
        q: 'How do I reset my password?',
        a: 'On the sign in screen, click Forgot password? and enter your email. You receive a 6-digit code that works for 10 minutes. Enter the code and set a new password. If the clinic has no email set up, ask the Super Admin for a temporary password.',
      },
      {
        q: 'What is the authenticator code?',
        a: 'It is a second sign in step with a 6-digit code from an authenticator app such as Google Authenticator. It is optional. You choose at your first sign in, and you can turn it on or off later in Settings, under Authenticator app. If you lost your phone, ask the Super Admin to reset your authenticator.',
      },
      {
        q: 'How many accounts can be created?',
        a: 'At most 2 staff accounts and 2 doctor accounts. After that, the sign up page shows that registration is closed. The Super Admin approves each new account before it can sign in. Accounts that are disabled or waiting for approval do not count.',
      },
      {
        q: 'What is the difference between Staff and Admin?',
        a: 'Staff add patients and consultations and manage the queue and appointments. The doctor (Admin) calls patients from the queue, verifies patients, writes doctor notes and sees the audit log.',
      },
    ],
  },
  {
    category: 'System',
    items: [
      {
        q: 'Why is there no morning briefing on the dashboard?',
        a: 'The morning briefing uses a local AI (Ollama). If Ollama is not installed or running, the briefing is not shown and AI chat is off. The rest of the app works fully without it.',
      },
      {
        q: 'How do I stop the web app?',
        a: 'For Docker/production: run "bash manage.sh stop" in the terminal. For local testing: run "bash manage.sh dev-stop". The app restarts automatically when the server reboots.',
      },
      {
        q: 'How do I back up the patient data?',
        a: 'Run "bash manage.sh backup" on the server to create a manual backup. For automatic daily backups, run "bash manage.sh backup-setup" once. Backups are saved to the /backups/ folder.',
      },
      {
        q: 'How do I access the system from another computer in the clinic?',
        a: 'Open a browser on any computer connected to the clinic\'s network. Type the server\'s IP address followed by :3100 (example: http://192.168.1.50:3100). If local DNS is set up, use the hostname instead.',
      },
    ],
  },
];
