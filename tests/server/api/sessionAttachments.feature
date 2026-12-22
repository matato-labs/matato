@backend
Feature: Large photo attachments

  Scenario: Two full-size photos fit in one message
    When I submit two 16 MiB photos together
    Then the photo upload succeeds

  Scenario: The combined size limit applies across all three files
    When I submit two 16 MiB photos together with a one-byte note
    Then the upload is rejected for exceeding 32 MiB together
