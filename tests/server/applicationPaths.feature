Feature: Matato data paths
  Scenario: A new installation uses the Matato data paths
    Given an empty home for application data
    When Matato resolves its default data paths
    Then Matato uses ".config/matato-dev" with database "matato.sqlite3"

  Scenario: An upgrade reuses the existing workspace and database
    Given an empty home for application data
    And an existing database at ".config/matato-pi-dev/matato-pi.sqlite3"
    And an existing directory at ".config/matato-dev"
    When Matato resolves its default data paths
    Then Matato uses ".config/matato-pi-dev" with database "matato-pi.sqlite3"

  Scenario: A custom data directory retains its existing database
    Given an empty home for application data
    And an existing database at "custom/matato-pi.sqlite3"
    When Matato resolves its data paths for "custom"
    Then Matato uses "custom" with database "matato-pi.sqlite3"
