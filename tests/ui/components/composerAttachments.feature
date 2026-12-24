@dom
Feature: Composer attachments

  Scenario: Filling the composer to exactly 32 MiB
    When I attach two 16 MiB photos in the composer
    And I try to attach a one-byte note
    Then only the two photos remain attached
    And the composer reports the 32 MiB combined limit for the note

  Scenario: Checking file details before sending
    When I attach a PDF and a spreadsheet in the composer
    Then each attachment shows its type and size
    When I remove "Report.pdf" from the composer
    Then only the spreadsheet remains in the attachment list

  Scenario: Keeping the right thumbnail when removing a photo
    When I attach a black GIF and a white GIF in the composer
    Then each photo shows its own thumbnail
    When I remove "black.gif" from the composer
    Then only the white GIF thumbnail remains
    When the white GIF fails to load
    Then its image placeholder appears
    When I remove "white.gif" from the composer
    Then the composer attachment list disappears
