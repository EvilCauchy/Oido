// The app's visible name. Change it here (and in index.html's <title>) to rename the app.
export const APP_NAME = 'Oído';

// Learner screens greet every learner account as LEARNER_NAME (the app has one
// learner), and mention TEACHER_NAME wherever a note or progress goes to the teacher.
export const LEARNER_NAME = 'Karen';
export const TEACHER_NAME = 'Jorge';

// Supabase project. The publishable key is designed to be public: access is
// controlled by the row-level security rules in supabase/setup.sql.
export const SUPABASE_URL = 'https://uwmlrapfohrxpxpmkvjg.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_kJSEkEK5zln-u7XOBkq68A_7oi3TUu-';

// A study "day" starts at 4am, so a late shift that ends after midnight
// still counts toward the day it started.
export const DAY_ROLLOVER_HOUR = 4;

// Days of history loaded on the device for charts and streaks.
export const HISTORY_DAYS = 120;
