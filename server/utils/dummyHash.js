// A bcrypt hash (cost 12, same as real passwords in models/User.js) of a random string nobody knows.
// Compared against when there is no real hash to check (unknown e-mail, locked account), so the answer
// takes as long as a real wrong password and its timing does not reveal whether an account exists
// (security round 3, task 5; was S12). It can never match: the input was random and is not stored.
const DUMMY_HASH = '$2a$12$/Dxv5XAVsg7RI7MpNMy5E.TdmMgf5wzvo1v84TSTkDg5Ji8xy7pJa';

module.exports = { DUMMY_HASH };
