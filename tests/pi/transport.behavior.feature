@behavior @backend
Feature: Pi transport

  Scenario: Fragmented UTF-8 and CRLF records preserve the Unicode reply
    When Pi writes fragmented records with Unicode
    Then fragmented UTF-8 and CRLF records preserve the Unicode reply

  Scenario: After malformed JSON, a fresh user prompt resumes queued work without replaying the interrupted turn
    When Pi writes malformed JSON before a new prompt
    Then after malformed JSON, a fresh user prompt resumes queued work without replaying the interrupted turn

  Scenario: A lost acknowledgement reaches the real 15-second RPC timeout without automatic retry
    When Pi drops an acknowledgement
    Then a lost acknowledgement reaches the real 15-second RPC timeout without automatic retry
