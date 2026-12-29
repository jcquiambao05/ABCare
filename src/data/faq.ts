// ABCare OmniFlow: static FAQ content
// Works offline, without the AI and without internet.
// This file is the only source of the FAQ. Edit it here.
// Put each step of an answer on its own line. Use the button names shown on the screen.

export interface FaqItem {
  q: string;
  a: string;
}

export interface FaqCategory {
  category: string;
  items: FaqItem[];
}

const lines = (...text: string[]) => text.join('\n');

export const FAQ_DATA: FaqCategory[] = [
  {
    category: 'Queue',
    items: [
      {
        q: 'How do I add a patient to today\'s queue?',
        a: lines(
          'Only staff can do this.',
          '1. Open the Queue page.',
          '2. For a booked patient, click Arrived beside the name under Today\'s appointments.',
          '3. For a patient without a booking, type the name or phone number under Walk-in patient and click Add.',
        ),
      },
      {
        q: 'How do I add a new patient who is not in the system yet?',
        a: lines(
          'Only staff can do this.',
          '1. On the Queue page, click New patient.',
          '2. Type the name, surname first, then a comma. Fill in the other details.',
          '3. Click Add patient. The patient is also added to the queue.',
          'If you click New patient on the Patients page, the patient is saved but not added to the queue.',
        ),
      },
      {
        q: 'How does the doctor call and finish a patient?',
        a: lines(
          '1. On the Queue page, click Call next patient. The status changes to In consult and the record opens.',
          '2. When the visit is over, close the record.',
          '3. Click Done beside the patient, then Mark as done.',
          '4. Click Book follow-up to book the next visit, or Not now.',
        ),
      },
      {
        q: 'What does "In consult" mean?',
        a: 'The doctor called this patient and is seeing them now. Only the doctor can mark the patient as done.',
      },
      {
        q: 'Can I change the order of patients in the queue?',
        a: 'Yes, if you are staff. Drag a row to its new place, or open the menu of the row and choose Move up or Move down. The new order is saved at once.',
      },
      {
        q: 'I added the wrong patient to the queue. What do I do?',
        a: lines(
          '1. Open the menu of the row.',
          '2. If the doctor already called the patient, choose Back to waiting and open the menu again.',
          '3. Choose Remove from queue, then click Remove.',
        ),
      },
      {
        q: 'What is "Close the day"?',
        a: 'It clears the queue at the end of the clinic day, including patients who are not done yet. Staff find it in the menu at the top of the Queue page. The visits still count in the dashboard.',
      },
    ],
  },
  {
    category: 'Appointments',
    items: [
      {
        q: 'How do I book an appointment?',
        a: lines(
          '1. On the Appointments page, click New appointment. You can also open a patient record and click Book.',
          '2. Select the patient, the doctor, the date and the time.',
          '3. Click Book appointment.',
        ),
      },
      {
        q: 'Why can I not select a date?',
        a: 'The clinic is closed on Sundays. The doctor can also block other dates under Schedule on the Appointments page.',
      },
      {
        q: 'How do I mark a patient as attended?',
        a: lines(
          'Today: click Arrived beside the name, on the Queue page or the Appointments page. The patient is also added to the queue.',
          'An earlier day: select the day on the Appointments page and click Mark attended.',
        ),
      },
      {
        q: 'What happens to missed appointments?',
        a: lines(
          'The system checks every 30 minutes. An appointment becomes a No-show when it is more than 30 minutes late and the patient was not marked as arrived.',
          'If the patient comes later on the same day, click Arrived.',
          'If the patient needs another day, choose Reschedule in the menu of the appointment.',
        ),
      },
      {
        q: 'How do I move an appointment to another day or time?',
        a: lines(
          '1. On the Appointments page, select the day.',
          '2. Open the menu of the appointment and choose Reschedule.',
          '3. Select the new date and time, then click Save new time.',
          '4. Tell the patient the new time. The app does not send a message about the change.',
          'For a repeating appointment, only that visit moves.',
        ),
      },
      {
        q: 'How do I cancel an appointment?',
        a: lines(
          '1. On the Appointments page, select the day.',
          '2. Open the menu of the appointment, choose Cancel appointment and confirm.',
          'For a repeating appointment, Cancel this and later visits also cancels the visits after it.',
        ),
      },
      {
        q: 'Can appointments repeat automatically?',
        a: lines(
          'Yes. When you book, set Repeat to Weekly, Monthly or Yearly.',
          'The visits are booked until the end date. Without an end date, they are booked for one year.',
          'Sundays, blocked days and full times are skipped. The app lists the skipped dates after booking.',
        ),
      },
    ],
  },
  {
    category: 'Patient records',
    items: [
      {
        q: 'How do I find a patient?',
        a: lines(
          '1. Click the search box at the top of any page, or press Ctrl + K.',
          '2. Type the name or phone number.',
          '3. Click the patient to open the record.',
        ),
      },
      {
        q: 'How do I correct patient details or add a photo?',
        a: lines(
          'Only staff can do this.',
          '1. Open the patient record. On the Overview tab, click Edit.',
          '2. Change the details. For a photo, click Upload photo and choose a JPEG, PNG or WebP image of up to 10 MB.',
          '3. Click Save details.',
        ),
      },
      {
        q: 'How do I record an allergy?',
        a: lines(
          'Only staff can do this.',
          '1. Open the patient record, then the History tab. Click Edit history.',
          '2. Under past medical history, select Allergies and write the name of each medicine or food.',
          '3. Click Save history. The allergy now shows in red at the top of the record.',
        ),
      },
      {
        q: 'How do I collect the privacy consent of an existing patient?',
        a: lines(
          'Only staff can do this.',
          '1. Open the patient record. On the Overview tab, go to Data privacy consent and click Collect signature.',
          '2. Let the patient or guardian read the text and sign inside the box.',
          '3. Click Confirm signature, then Save consent.',
          'To see a saved signature, click View signature.',
        ),
      },
      {
        q: 'What does "Possible duplicate" mean?',
        a: 'Another patient has the same name or contact number. Check that this is a different person. If it is, click Save anyway.',
      },
      {
        q: 'What information is in the History tab?',
        a: 'Past medical history, personal and social history, family history, maintenance medications and travel history. Consultations are in the Consults tab.',
      },
      {
        q: 'How do I add a scan of the paper chart?',
        a: 'Only staff can do this. Open the patient record, then the Files tab, and click Upload file. Use a PDF, JPEG, PNG or WebP file of up to 20 MB.',
      },
      {
        q: 'How do I print a patient record?',
        a: lines(
          '1. Open the patient record.',
          '2. Open the menu beside Book and choose Print.',
          '3. Select the sections you need and click Print.',
        ),
      },
      {
        q: 'What do "Verified" and "Not yet checked by doctor" mean?',
        a: lines(
          'Verified means the doctor checked the patient information and confirmed that it is correct. Other records show Not yet checked by doctor.',
          'Only the doctor can click Verify patient. The Not checked tab on the Patients page lists the records that still need this.',
        ),
      },
      {
        q: 'What is the difference between Archive and Delete?',
        a: lines(
          'Archive hides the patient from the patient list and keeps all records. Staff can archive, and the Super Admin can restore the patient.',
          'Delete permanently erases all records of an archived patient. Only the Super Admin can do this, and it cannot be undone.',
        ),
      },
    ],
  },
  {
    category: 'Consultations',
    items: [
      {
        q: 'How do I add a consultation?',
        a: lines(
          'Only staff can do this.',
          '1. Open the patient record and click Start consultation.',
          '2. Fill in the vitals, the findings, and the assessment and plan. At least one of them is needed.',
          '3. Click Save consultation.',
        ),
      },
      {
        q: 'What vitals can I record?',
        a: 'Blood pressure (systolic and diastolic), heart rate, temperature, SpO₂, weight and height. All are optional. High or low readings show in red after saving.',
      },
      {
        q: 'What does "Pending review" mean?',
        a: 'The consultation was saved but not marked as reviewed yet. The doctor clicks Mark reviewed beside it. Staff can choose Mark reviewed in the menu of the consultation. It then shows Reviewed with the date.',
      },
      {
        q: 'What are doctor notes?',
        a: 'Notes that the doctor writes under a consultation in the Consults tab. They are saved when the doctor clicks outside the box. Staff cannot see them.',
      },
    ],
  },
  {
    category: 'Prescriptions',
    items: [
      {
        q: 'How do I write a prescription?',
        a: lines(
          'Only the doctor can do this.',
          '1. Open the patient record, then the Prescriptions tab.',
          '2. Click New prescription.',
          '3. Fill in the medicine name, quantity and remarks, then click Save prescription.',
          '4. Repeat these steps for each medicine.',
        ),
      },
      {
        q: 'How do I prescribe the same medicine again?',
        a: 'Only the doctor can do this. In the Prescriptions tab, open the menu of the medicine and choose Prescribe again. Check the details and click Save prescription.',
      },
      {
        q: 'How do I print a prescription?',
        a: lines(
          'Doctors and staff can do this.',
          '1. Open the patient record, then the Prescriptions tab.',
          '2. Click Print prescription. This prints all typed medicines of the latest day on one form.',
          '3. For an earlier day, open the menu of a medicine from that day and choose Print this day\'s prescription.',
          'Empty lines on the form, such as the license number, are filled in by hand.',
        ),
      },
      {
        q: 'What does "This patient may be allergic" mean?',
        a: lines(
          'The medicine matches an allergy in the patient record, or belongs to the same group of medicines.',
          'Click Go back to choose another medicine.',
          'Click Prescribe anyway only if you decided that it is safe. Your confirmation is saved in the audit log.',
        ),
      },
      {
        q: 'Does the app find every allergy?',
        a: 'No. It compares the medicine name with the allergies written in the record, and it knows only some medicine groups and brands. If an allergy is not written or is misspelled, there may be no warning. Always ask the patient.',
      },
    ],
  },
  {
    category: 'Accounts and sign in',
    items: [
      {
        q: 'Why was I signed out?',
        a: lines(
          'The app signs you out after 15 minutes without activity, to protect patient records.',
          'One minute before, it asks "Are you still there?" Click Stay signed in to continue. Text that is not saved is lost when you are signed out.',
          'You are also signed out when your password is changed on another computer, or when the Super Admin disables your account.',
        ),
      },
      {
        q: 'My account is locked. What do I do?',
        a: 'After 5 wrong passwords, the account is locked for 15 minutes. Wait and try again, or ask the Super Admin to click Unlock in the Admin panel.',
      },
      {
        q: 'I forgot my password. What do I do?',
        a: lines(
          '1. On the sign in screen, click Forgot password?',
          '2. Enter your work email and click Send code.',
          '3. Enter the 6-digit code from the email and a new password. The code works for 10 minutes.',
          'If no email arrives, ask the Super Admin for a temporary password. You choose a new password at the next sign in.',
        ),
      },
      {
        q: 'How do I change my password?',
        a: 'Open Settings. Under Password, enter the current password and the new password twice, then click Change password. Other computers where you are signed in are signed out.',
      },
      {
        q: 'What is the authenticator code?',
        a: lines(
          'It is a 6-digit code from an app on your phone, such as Google Authenticator. It is an optional second step at sign in.',
          'You can turn it on or off in Settings, under Authenticator app.',
          'If you lost your phone, ask the Super Admin to reset your authenticator.',
        ),
      },
      {
        q: 'How do I get an account?',
        a: lines(
          'Request access from the sign in screen. The Super Admin approves each new account before it can sign in.',
          'The clinic can have 2 staff accounts and 2 doctor accounts. When all places are taken, registration is closed.',
        ),
      },
      {
        q: 'What can each role do?',
        a: lines(
          'Staff add and archive patients, write consultations, and manage the queue and appointments.',
          'The doctor calls patients from the queue, verifies patients, writes prescriptions and doctor notes, sets the schedule and sees the audit log.',
          'The Super Admin manages accounts and archived patients. The Super Admin can view patient records but cannot change them.',
        ),
      },
    ],
  },
  {
    category: 'System',
    items: [
      {
        q: 'What does "Discard what you typed?" mean?',
        a: 'You are leaving a form that is not saved. Click Keep editing to go back and save it. Click Discard to leave without saving.',
      },
      {
        q: 'How do I make the text larger or use dark colors?',
        a: 'Open Settings. Under Appearance, choose the text size and the theme. This changes only your own account.',
      },
      {
        q: 'Why is there no morning briefing on the dashboard?',
        a: 'The morning briefing and the chat need the local AI (Ollama). When it is not running, both are off. The rest of the app works normally.',
      },
      {
        q: 'How do I open the app on another computer in the clinic?',
        a: 'Connect the computer to the clinic network and open the clinic address of the app in a browser. Ask the person who manages the server for the address.',
      },
      {
        q: 'How do I back up the patient data?',
        a: lines(
          'For the person who manages the server. Run these commands in the project folder.',
          'One backup now: bash manage.sh backup',
          'A backup every day at 2:00 AM: bash manage.sh backup-setup',
          'The files are saved in the backups folder of the project. Automatic backups are kept for 7 days.',
        ),
      },
      {
        q: 'How do I stop or start the app?',
        a: lines(
          'For the person who manages the server. Run these commands in the project folder.',
          'Stop: bash manage.sh stop',
          'Start: bash manage.sh start',
        ),
      },
    ],
  },
];
