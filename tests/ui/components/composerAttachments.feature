@dom
Feature: Composer attachment limits

  Scenario: Filling the composer to exactly 32 MiB
    When I attach two 16 MiB photos in the composer
    And I try to attach a one-byte note
    Then only the two photos remain attached
    And the composer reports the 32 MiB combined limit for the note

  Scenario: Checking file details before sending
    When I attach a PDF and a spreadsheet in the composer
    Then each attachment shows its type and size
    When I remove the PDF from the composer
    Then only the spreadsheet remains in the attachment list
